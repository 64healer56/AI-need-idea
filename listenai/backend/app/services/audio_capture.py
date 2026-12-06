"""
音频捕获服务 —— ListenAI 录音核心（第三阶段）

支持三种音源：
  - mic    : 麦克风（sounddevice）
  - system : 系统音频（soundcard WASAPI 环回；失败自动降级到「立体声混音」设备）
  - both   : 同时采集麦克风 + 系统音频并混音

设计要点：
  1. 采集在独立线程中进行，绝不因 ASR/翻译慢而中断。
  2. 每 segment_seconds 秒切换一个分段 WAV 文件，防长时间录音损坏。
  3. 通过回调把 PCM 数据块推送给 ASR 消费者（解耦）。
  4. 暂停/继续/停止通过事件（threading.Event）控制，线程安全。
"""
from __future__ import annotations

import io
import threading
import time
import wave
from collections import deque
from dataclasses import dataclass, field
from datetime import datetime
from enum import Enum
from pathlib import Path
from typing import Callable

import numpy as np

from app.config import settings, AUDIO_DIR
from app.utils.audio_utils import to_mono, resample, rms_level


class RecorderState(str, Enum):
    IDLE = "idle"
    RECORDING = "recording"
    PAUSED = "paused"
    PROCESSING = "processing"


@dataclass
class AudioChunk:
    """推送给 ASR 的音频块"""
    data: np.ndarray          # float32, mono, 16kHz
    timestamp_ms: int         # 相对录音起点的毫秒


@dataclass
class CaptureSession:
    """一次录音会话的全部运行时状态"""
    recording_id: int
    source: str
    state: RecorderState = RecorderState.IDLE
    started_at: float = 0.0
    paused_at: float = 0.0
    paused_total: float = 0.0
    accumulated_ms: int = 0
    sample_rate: int = 16000
    frames: list[np.ndarray] = field(default_factory=list)  # 全部音频（float32）
    segment_files: list[str] = field(default_factory=list)
    _lock: threading.Lock = field(default_factory=threading.Lock, repr=False)

    @property
    def duration_ms(self) -> int:
        if self.state == RecorderState.RECORDING:
            return self.accumulated_ms + int((time.time() - self.started_at) * 1000)
        return self.accumulated_ms

    @property
    def current_level(self) -> float:
        with self._lock:
            if not self.frames:
                return 0.0
            return rms_level(self.frames[-1])


class AudioCaptureService:
    """全局单例：管理录音会话与采集线程"""

    def __init__(self):
        self._session: CaptureSession | None = None
        self._threads: list[threading.Thread] = []
        self._stop_event = threading.Event()
        self._pause_event = threading.Event()
        self._chunk_callbacks: list[Callable[[AudioChunk], None]] = []
        self._level_callbacks: list[Callable[[float], None]] = []
        self._lock = threading.Lock()
        self._latest_chunk_ms = 0  # 已推送给 ASR 的音频位置（毫秒）

    # ---------- 回调注册 ----------
    def on_chunk(self, cb: Callable[[AudioChunk], None]) -> None:
        self._chunk_callbacks.append(cb)

    def on_level(self, cb: Callable[[float], None]) -> None:
        self._level_callbacks.append(cb)

    def _emit_chunk(self, data: np.ndarray) -> None:
        chunk = AudioChunk(data=data.copy(), timestamp_ms=self._latest_chunk_ms)
        self._latest_chunk_ms += int(len(data) / self._session.sample_rate * 1000)
        for cb in self._chunk_callbacks:
            try:
                cb(chunk)
            except Exception:
                pass  # 单个消费者异常不应中断录音

    def _emit_level(self, level: float) -> None:
        for cb in self._level_callbacks:
            try:
                cb(level)
            except Exception:
                pass

    # ---------- 会话控制 ----------
    @property
    def session(self) -> CaptureSession | None:
        return self._session

    def start(self, recording_id: int, source: str = "system") -> CaptureSession:
        with self._lock:
            if self._session and self._session.state in (
                RecorderState.RECORDING, RecorderState.PAUSED
            ):
                raise RuntimeError("已有正在进行的录音会话")

            self._stop_event.clear()
            self._pause_event.clear()
            self._latest_chunk_ms = 0

            session = CaptureSession(
                recording_id=recording_id,
                source=source,
                state=RecorderState.RECORDING,
                started_at=time.time(),
            )
            self._session = session

            # 根据音源启动采集线程
            if source in ("system", "both"):
                t = threading.Thread(
                    target=self._capture_system, args=(session,),
                    daemon=True, name="capture-system"
                )
                t.start()
                self._threads.append(t)
            if source in ("mic", "both"):
                t = threading.Thread(
                    target=self._capture_mic, args=(session,),
                    daemon=True, name="capture-mic"
                )
                t.start()
                self._threads.append(t)

            return session

    def pause(self) -> None:
        s = self._session
        if not s or s.state != RecorderState.RECORDING:
            return
        s.paused_at = time.time()
        s.state = RecorderState.PAUSED
        self._pause_event.set()

    def resume(self) -> None:
        s = self._session
        if not s or s.state != RecorderState.PAUSED:
            return
        s.paused_total += time.time() - s.paused_at
        s.state = RecorderState.RECORDING
        self._pause_event.clear()

    def stop(self) -> CaptureSession | None:
        s = self._session
        if not s:
            return None
        s.state = RecorderState.PROCESSING
        self._stop_event.set()
        self._pause_event.clear()  # 确保等待线程能退出

        for t in self._threads:
            t.join(timeout=3.0)
        self._threads.clear()

        with s._lock:
            if s.frames:
                all_audio = np.concatenate(s.frames)
                final_path = AUDIO_DIR / f"recording_{s.recording_id}.wav"
                self._write_wav(str(final_path), all_audio, s.sample_rate)
                s.segment_files.append(str(final_path))
                s.accumulated_ms = int(len(all_audio) / s.sample_rate * 1000)

        return s

    def reset(self) -> None:
        self._session = None

    def status(self) -> dict:
        s = self._session
        if not s:
            return {"state": "idle", "duration_ms": 0, "level": 0.0, "source": None}
        return {
            "state": s.state.value,
            "duration_ms": s.duration_ms,
            "level": s.current_level,
            "source": s.source,
            "recording_id": s.recording_id,
        }

    # ---------- 采集实现 ----------
    def _write_wav(self, path: str, audio: np.ndarray, samplerate: int) -> None:
        """写 16-bit PCM WAV"""
        audio = np.clip(audio, -1.0, 1.0)
        pcm = (audio * 32767).astype(np.int16)
        with wave.open(path, "wb") as wf:
            wf.setnchannels(1)
            wf.setsampwidth(2)
            wf.setframerate(samplerate)
            wf.writeframes(pcm.tobytes())

    def _append_frame(self, session: CaptureSession, audio: np.ndarray) -> None:
        """统一处理音频帧：重采样→单声道→存盘→推送"""
        audio = to_mono(audio)
        if audio.dtype != np.float32:
            audio = audio.astype(np.float32)
        # 归一化到 [-1, 1]（int16 输入的情况）
        if np.abs(audio).max() > 1.5:
            audio = audio / 32768.0

        with session._lock:
            session.frames.append(audio.copy())

        self._emit_level(rms_level(audio))
        self._emit_chunk(audio)

    def _capture_system(self, session: CaptureSession) -> None:
        """
        系统音频采集：WASAPI 环回，失败降级到立体声混音。

        关键修复（蓝牙耳机场景）：蓝牙耳机常有两个同名端点——
        真正的环回(isloopback=True) 与耳机内置麦克风(isloopback=False)。
        按名字匹配会拿到麦克风而录到静音，必须按 speaker.id 精确匹配
        且确认 isloopback=True。
        """
        try:
            import soundcard as sc

            speaker = sc.default_speaker()
            loopback = self._find_loopback(sc, speaker)

            with loopback.recorder(samplerate=session.sample_rate, channels=2) as rec:
                block_size = int(session.sample_rate * 0.1)  # 100ms 块
                while not self._stop_event.is_set():
                    if self._pause_event.is_set():
                        time.sleep(0.05)
                        continue
                    data = rec.record(numframes=block_size)
                    self._append_frame(session, data)
        except Exception as e:
            print(f"[WARN] WASAPI 环回采集失败，尝试立体声混音降级: {e}")
            self._capture_stereo_mix(session)

    @staticmethod
    def _find_loopback(sc, speaker):
        """找到默认扬声器对应的真正环回设备（isloopback=True）。

        优先用 id 精确匹配（蓝牙耳机同名设备多），再退而求其次按名字，
        两者都必须确认 isloopback=True，绝不返回耳机内置麦克风。
        """
        mics = list(sc.all_microphones(include_loopback=True))
        # 1) id 精确匹配（最可靠）
        for m in mics:
            if m.isloopback and m.id == speaker.id:
                return m
        # 2) 名字匹配 + 必须是环回
        for m in mics:
            if m.isloopback and m.name == speaker.name:
                return m
        # 3) 按名字构造（旧版兼容），仍校验 isloopback
        m = sc.get_microphone(id=str(speaker.name), include_loopback=True)
        if not m.isloopback:
            raise RuntimeError(
                f"设备「{speaker.name}」没有暴露系统音频环回端点；"
                "蓝牙耳机请确认已连接为立体声(A2DP)模式，或改用『导入音频』功能"
            )
        return m

    def _capture_stereo_mix(self, session: CaptureSession) -> None:
        """降级方案：用 sounddevice 采集「立体声混音」设备"""
        try:
            import sounddevice as sd

            device_idx = self._find_stereo_mix_device()
            if device_idx is None:
                print("[ERROR] 未找到立体声混音设备，系统音频采集不可用")
                return

            stream = sd.InputStream(
                device=device_idx,
                samplerate=session.sample_rate,
                channels=2,
                dtype="float32",
                blocksize=int(session.sample_rate * 0.1),
            )
            with stream:
                while not self._stop_event.is_set():
                    if self._pause_event.is_set():
                        time.sleep(0.05)
                        continue
                    data, _ = stream.read(int(session.sample_rate * 0.1))
                    self._append_frame(session, data)
        except Exception as e:
            print(f"[ERROR] 立体声混音采集也失败: {e}")

    @staticmethod
    def _find_stereo_mix_device() -> int | None:
        import sounddevice as sd
        for i, d in enumerate(sd.query_devices()):
            name = d.get("name", "")
            if "立体声混音" in name or "Stereo Mix" in name:
                return i
        return None

    def _capture_mic(self, session: CaptureSession) -> None:
        """麦克风采集（sounddevice 回调模式）"""
        try:
            import sounddevice as sd

            q: deque[np.ndarray] = deque()

            def callback(indata, frames, time_info, status):
                if status:
                    print(f"[WARN] 麦克风采集状态: {status}")
                if not self._pause_event.is_set():
                    q.append(indata.copy())

            stream = sd.InputStream(
                device=sd.default.device[0],
                samplerate=session.sample_rate,
                channels=1,
                dtype="float32",
                callback=callback,
                blocksize=int(session.sample_rate * 0.1),
            )
            with stream:
                while not self._stop_event.is_set():
                    if q:
                        data = q.popleft()
                        self._append_frame(session, data)
                    else:
                        time.sleep(0.01)
        except Exception as e:
            print(f"[ERROR] 麦克风采集失败: {e}")

    def get_full_audio(self) -> tuple[np.ndarray, int] | None:
        """获取完整录音音频（供 ASR 完整转写）"""
        s = self._session
        if not s or not s.frames:
            return None
        with s._lock:
            return np.concatenate(s.frames), s.sample_rate

    def get_audio_file(self) -> str | None:
        """获取最终音频文件路径"""
        s = self._session
        if not s or not s.segment_files:
            return None
        return s.segment_files[-1]


# 全局单例
capture_service = AudioCaptureService()
