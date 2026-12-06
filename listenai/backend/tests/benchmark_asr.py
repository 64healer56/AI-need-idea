"""ASR speed benchmark on a 60-second slice of a real audio file."""
from __future__ import annotations

import os
import sys
import time
from pathlib import Path

os.environ.setdefault("HF_ENDPOINT", "https://hf-mirror.com")
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import soundfile as sf
from faster_whisper import WhisperModel

AUDIO = Path(r"E:\WorkBuddy输出\ListenAI\backend\data\audio\imported_1.mp3")

audio, sr = sf.read(str(AUDIO), dtype="float32", always_2d=True)
slice_ = audio[: sr * 60].mean(axis=1)
if sr != 16000:
    from app.utils.audio_utils import resample
    slice_ = resample(slice_.reshape(-1, 1), sr, 16000).reshape(-1)
print(f"audio: {sr} Hz -> 16000 Hz, {len(slice_) / 16000:.1f}s, CPUs={os.cpu_count()}", flush=True)

for name, beam, words in [("tiny", 1, False), ("small", 5, True)]:
    t0 = time.time()
    model = WhisperModel(name, device="cpu", compute_type="int8")
    t_load = time.time() - t0
    t1 = time.time()
    segments, _ = model.transcribe(
        slice_, language="en", beam_size=beam, vad_filter=True,
        word_timestamps=words, condition_on_previous_text=True,
    )
    text = " ".join(s.text for s in segments)
    t_run = time.time() - t1
    print(
        f"RESULT model={name} beam={beam} words={words} "
        f"load={t_load:.1f}s run={t_run:.1f}s rtf={t_run / 60:.2f} "
        f"chars={len(text)}",
        flush=True,
    )
