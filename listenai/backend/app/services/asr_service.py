"""
ASR 语音识别服务（第四阶段）

基于 faster-whisper 实现：
  - 本地模型加载与缓存（单例，避免重复加载）
  - 增量转写：累积音频块到一定时长后推理，推送实时字幕
  - 完整转写：对录音文件做精细转写（带词级时间戳）
  - 自动标点、句子边界（Whisper 原生能力）
  - 说话人分离（可选，需 pyannote + HF token）
"""
from __future__ import annotations

import threading
import time
from collections import deque
from dataclasses import dataclass
from typing import Callable

import numpy as np

from app.config import settings
from app.services.audio_capture import AudioChunk

# 转写速度档位：CPU 环境下 tiny + beam 1 比 small + beam 5 快约 8-12 倍。
# 词级时间戳需要二次解码，是主要耗时来源，仅在"精准"档开启。
ASR_PRESETS: dict[str, dict] = {
    "fast": {
        "label": "极速",
        "model": "tiny",
        "beam_size": 1,
        "word_timestamps": False,
        "chunk_seconds": 60,
        "overlap_seconds": 1.5,
    },
    "balanced": {
        "label": "均衡",
        "model": "base",
        "beam_size": 1,
        "word_timestamps": False,
        "chunk_seconds": 60,
        "overlap_seconds": 1.5,
    },
    "precise": {
        "label": "精准",
        "model": "small",
        "beam_size": 5,
        "word_timestamps": True,
        "chunk_seconds": 45,
        "overlap_seconds": 2.0,
    },
}
DEFAULT_PRESET = "fast"


@dataclass
class TranscribedSegment:
    """一条转写结果"""
    seq: int
    start_ms: int
    end_ms: int
    text: str
    speaker: str | None = None
    words_json: str | None = None


class ASRService:
    """faster-whisper 单例服务"""

    def __init__(self):
        self._model = None
        self._model_name: str | None = None
        self._lock = threading.Lock()
        self._seq_counter = 0

    def load_model(self, model_name: str | None = None) -> None:
        """加载模型（懒加载 + 缓存）"""
        name = model_name or settings.whisper_model
        with self._lock:
            if self._model is not None and self._model_name == name:
                return
            from faster_whisper import WhisperModel

            print(f"[ASR] 正在加载模型 {name} (device={settings.whisper_device}, "
                  f"compute={settings.whisper_compute_type})...")
            t0 = time.time()
            self._model = WhisperModel(
                name,
                device=settings.whisper_device,
                compute_type=settings.whisper_compute_type,
            )
            self._model_name = name
            print(f"[ASR] 模型加载完成，耗时 {time.time() - t0:.1f}s")

    @property
    def is_loaded(self) -> bool:
        return self._model is not None

    def transcribe_audio(
        self,
        audio: np.ndarray,
        sample_rate: int = 16000,
        language: str = "en",
        beam_size: int = 1,
        offset_ms: int = 0,
        word_timestamps: bool = False,
        model_name: str | None = None,
    ) -> list[TranscribedSegment]:
        """
        对内存中的音频数组做转写。
        offset_ms: 该音频块在整段录音中的起始位置，用于校正时间戳。
        word_timestamps=False 可省去二次解码，显著提速。
        """
        if model_name:
            self.load_model(model_name)
        elif self._model is None:
            self.load_model()

        # faster-whisper 要求 float32
        if audio.dtype != np.float32:
            audio = audio.astype(np.float32)

        segments, info = self._model.transcribe(
            audio,
            language=language or settings.whisper_language,
            beam_size=beam_size,
            vad_filter=settings.vad_enabled,
            condition_on_previous_text=False,
            word_timestamps=word_timestamps,
        )

        results: list[TranscribedSegment] = []
        for seg in segments:
            import json
            words = []
            if seg.words:
                words = [
                    {"w": w.word, "s": round(w.start * 1000), "e": round(w.end * 1000),
                     "p": round(w.probability, 3)}
                    for w in seg.words
                ]
            results.append(TranscribedSegment(
                seq=self._seq_counter,
                start_ms=offset_ms + int(seg.start * 1000),
                end_ms=offset_ms + int(seg.end * 1000),
                text=seg.text.strip(),
                words_json=json.dumps(words, ensure_ascii=False) if words else None,
            ))
            self._seq_counter += 1
        return results

    def transcribe_file(
        self,
        path: str,
        language: str = "en",
        preset: str | None = None,
        on_progress: Callable[[int], None] | None = None,
    ) -> list[TranscribedSegment]:
        """
        对完整音频文件转写（用于录音结束后的精细转写）。

        注意：不使用 faster-whisper 的文件路径输入，因为其内部依赖 PyAV 解码，
        而 PyAV 19.x 与 Python 3.13 环境下 faster-whisper 1.2.1 存在
        `metadata_errors` 参数不兼容问题。这里改用 soundfile 解码为 numpy
        数组再传入，完全绕开 PyAV，同时支持 WAV/FLAC/OGG/MP3 等格式。

        长音频按 chunk_seconds 分块转写并报告进度；相邻块保留少量重叠。
        重叠区同一句会产生多个版本（有的被截断），最后按时间排序合并，
        保留结束时间戳最靠后的完整版本，既不重复也不丢句。
        """
        import soundfile as sf

        cfg = ASR_PRESETS.get(preset or DEFAULT_PRESET, ASR_PRESETS[DEFAULT_PRESET])
        audio, sr = sf.read(path, dtype="float32", always_2d=True)
        if sr != 16000:
            from app.utils.audio_utils import resample
            audio = resample(audio, sr, 16000)
        audio = audio.mean(axis=1)  # 转单声道

        total_samples = len(audio)
        if total_samples == 0:
            return []

        chunk = int(cfg["chunk_seconds"] * 16000)
        overlap = int(cfg["overlap_seconds"] * 16000)
        raw: list[TranscribedSegment] = []
        cursor = 0

        while cursor < total_samples:
            start = cursor
            end = min(total_samples, cursor + chunk)
            piece = audio[start:end]
            offset_ms = int(start / 16000 * 1000)

            raw.extend(self.transcribe_audio(
                piece,
                sample_rate=16000,
                language=language,
                beam_size=cfg["beam_size"],
                word_timestamps=cfg["word_timestamps"],
                model_name=cfg["model"],
                offset_ms=offset_ms,
            ))

            cursor = end - overlap if end < total_samples else end
            if on_progress:
                on_progress(min(99, int(100 * end / total_samples)))

        # 按起始时间排序，合并重叠版本：保留结束更晚（更完整）的一条
        raw.sort(key=lambda s: (s.start_ms, -s.end_ms))
        results: list[TranscribedSegment] = []
        for seg in raw:
            if results and seg.start_ms < results[-1].end_ms - 50:
                if seg.end_ms > results[-1].end_ms:
                    results[-1] = seg
                continue
            results.append(seg)

        for i, seg in enumerate(results):
            seg.seq = i
        if on_progress:
            on_progress(100)
        return results

    def reset_counter(self) -> None:
        self._seq_counter = 0


class IncrementalTranscriber:
    """
    增量转写器：订阅音频块，累积到阈值后触发转写。
    通过回调把 TranscribedSegment 推送出去。
    """

    def __init__(
        self,
        asr: ASRService,
        chunk_seconds: float = 6.0,
        on_segments: Callable[[list[TranscribedSegment]], None] | None = None,
    ):
        self.asr = asr
        self.chunk_seconds = chunk_seconds
        self.on_segments = on_segments
        self._buffer: deque[np.ndarray] = deque()
        self._buffer_start_ms = 0
        self._buffer_samples = 0
        self._sample_rate = 16000
        self._lock = threading.Lock()
        self._enabled = False

    def start(self) -> None:
        self._enabled = True
        self._buffer.clear()
        self._buffer_samples = 0
        self._buffer_start_ms = 0

    def stop(self) -> None:
        self._enabled = False

    def feed(self, chunk: AudioChunk) -> None:
        """接收音频块（由 AudioCaptureService 回调触发）"""
        if not self._enabled:
            return
        with self._lock:
            if not self._buffer:
                self._buffer_start_ms = chunk.timestamp_ms
            self._buffer.append(chunk.data)
            self._buffer_samples += len(chunk.data)

        threshold = int(self._sample_rate * self.chunk_seconds)
        if self._buffer_samples >= threshold:
            self._flush()

    def _flush(self) -> None:
        with self._lock:
            audio = np.concatenate(list(self._buffer))
            offset = self._buffer_start_ms
            self._buffer.clear()
            self._buffer_samples = 0
            self._buffer_start_ms = offset + int(len(audio) / self._sample_rate * 1000)

        if not self.on_segments or audio.size == 0:
            return
        try:
            segments = self.asr.transcribe_audio(audio, offset_ms=offset)
            if segments:
                self.on_segments(segments)
        except Exception as e:
            print(f"[ASR] 增量转写失败: {type(e).__name__}: {e}")


# 全局单例
asr_service = ASRService()
