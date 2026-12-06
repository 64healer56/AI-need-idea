"""时间格式化工具"""
from __future__ import annotations


def ms_to_srt(ms: int) -> str:
    """毫秒转 SRT 时间格式 HH:MM:SS,mmm"""
    ms = max(0, int(ms))
    hours, ms = divmod(ms, 3_600_000)
    minutes, ms = divmod(ms, 60_000)
    seconds, ms = divmod(ms, 1000)
    return f"{hours:02d}:{minutes:02d}:{seconds:02d},{ms:03d}"


def ms_to_clock(ms: int) -> str:
    """毫秒转 MM:SS 时钟格式（录音时长显示）"""
    total = max(0, int(ms)) // 1000
    minutes, seconds = divmod(total, 60)
    return f"{minutes:02d}:{seconds:02d}"


def ms_to_precise(ms: int) -> str:
    """毫秒转 M:SS.mmm"""
    ms = max(0, int(ms))
    minutes, ms = divmod(ms, 60_000)
    seconds, ms = divmod(ms, 1000)
    return f"{minutes}:{seconds:02d}.{ms:03d}"
