"""音频处理工具函数"""
from __future__ import annotations

import numpy as np
import soundfile as sf
from pathlib import Path


def write_wav(path: str | Path, audio: np.ndarray, samplerate: int = 16000) -> None:
    """将 numpy 音频数组写为 WAV 文件"""
    sf.write(str(path), audio, samplerate, subtype="PCM_16")


def read_wav(path: str | Path) -> tuple[np.ndarray, int]:
    """读取 WAV 文件，返回 (audio, samplerate)"""
    data, sr = sf.read(str(path), dtype="float32", always_2d=True)
    return data, sr


def to_mono(audio: np.ndarray) -> np.ndarray:
    """多声道转单声道"""
    if audio.ndim == 1:
        return audio
    return audio.mean(axis=1)


def resample(audio: np.ndarray, src_sr: int, dst_sr: int) -> np.ndarray:
    """线性插值重采样（不依赖 scipy，轻量，支持多声道）"""
    if src_sr == dst_sr:
        return audio
    n_out = int(len(audio) / src_sr * dst_sr)
    dst_idx = np.linspace(0, len(audio) - 1, n_out)
    src_idx = np.arange(len(audio))

    if audio.ndim == 1:
        return np.interp(dst_idx, src_idx, audio).astype(audio.dtype)
    # 多声道：逐声道插值
    channels = [
        np.interp(dst_idx, src_idx, audio[:, c]).astype(audio.dtype)
        for c in range(audio.shape[1])
    ]
    return np.stack(channels, axis=1)


def rms_level(audio: np.ndarray) -> float:
    """计算音频 RMS 电平（用于音量指示）"""
    if audio.size == 0:
        return 0.0
    return float(np.sqrt(np.mean(audio ** 2)))
