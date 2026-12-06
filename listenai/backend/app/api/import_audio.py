"""
音频文件导入 API

把已有的英语音频（WAV/FLAC/OGG/MP3 等 soundfile 可解码格式）导入系统，
走与录音相同的后台流程：ASR 转写 → LLM 翻译 → 写入数据库。
这样用户可以把网课录音、播客、视频提取的音频直接丢进来转写，无需实时录音。
"""
from __future__ import annotations

from datetime import datetime
from pathlib import Path

from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, UploadFile
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from app.config import AUDIO_DIR
from app.database import get_db
from app.models import Recording, User
from app.schemas import APIResponse
from app.auth import get_current_user
from app.api.recording import process_recording

router = APIRouter(prefix="/api/import", tags=["音频导入"])

# 单文件大小上限 500MB（音频足够长，防止误传超大文件耗尽内存）
MAX_FILE_SIZE = 500 * 1024 * 1024
# soundfile/libsndfile 实际可解码的常见格式
SUPPORTED_EXT = {".wav", ".flac", ".ogg", ".oga", ".mp3", ".aiff", ".aif"}


@router.post("/audio", response_model=APIResponse)
async def import_audio(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    title: str | None = Form(None),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """
    上传音频文件并转写。

    返回 recording_id，前端据此跳转到字幕页轮询处理进度。
    格式支持取决于本机 libsndfile；无法解码时明确报错，不伪造成功。
    """
    original_name = Path(file.filename or "audio").name
    ext = Path(original_name).suffix.lower()

    if ext not in SUPPORTED_EXT:
        return APIResponse(
            code=400,
            message=(
                f"不支持的格式：{ext or '无扩展名'}。"
                f"支持 {', '.join(sorted(SUPPORTED_EXT))}；"
                "M4A/AAC 请先转为 MP3 或 WAV 再导入。"
            ),
        )

    # 流式读取并限制大小（分块，避免超大文件一次性吃满内存）
    chunks: list[bytes] = []
    total = 0
    while True:
        block = await file.read(1024 * 1024)
        if not block:
            break
        total += len(block)
        if total > MAX_FILE_SIZE:
            return APIResponse(code=400, message="文件超过 500MB 上限")
        chunks.append(block)
    data = b"".join(chunks)

    if total == 0:
        return APIResponse(code=400, message="文件为空")

    # 用 soundfile 实际探测解码能力和时长（不依赖扩展名自称）
    import soundfile as sf

    rec = Recording(
        owner_id=user.id,
        title=(title or Path(original_name).stem)[:200],
        source="file",
        status="processing",
        started_at=datetime.now(),
        ended_at=datetime.now(),
        audio_format=ext.lstrip("."),
    )
    db.add(rec)
    await db.flush()
    rec_id = rec.id

    # 保存文件（用 recording_id 命名，避免中文文件名与重名冲突）
    dest = AUDIO_DIR / f"imported_{rec_id}{ext}"
    dest.write_bytes(data)
    rec.audio_path = str(dest)

    try:
        info = sf.info(str(dest))
        duration_ms = int(info.duration * 1000)
        sample_rate = info.samplerate
        channels = info.channels
    except Exception as e:
        # 解码失败：删除文件与记录，明确报错
        dest.unlink(missing_ok=True)
        await db.delete(rec)
        await db.commit()
        return APIResponse(
            code=400,
            message=(
                f"无法解码该音频（{type(e).__name__}）。"
                "请确认文件未损坏，或用 ffmpeg 转成 WAV 后重试。"
            ),
        )

    rec.duration_ms = duration_ms
    await db.commit()

    # 后台转写（复用录音的 ASR + 翻译流程）
    background_tasks.add_task(process_recording, rec_id, str(dest))
    print(f"[导入] rec_id={rec_id}, 文件={original_name}, 时长={duration_ms}ms, "
          f"采样率={sample_rate}, 声道={channels}", flush=True)

    return APIResponse(
        data={
            "recording_id": rec_id,
            "duration_ms": duration_ms,
            "sample_rate": sample_rate,
            "channels": channels,
            "title": rec.title,
        },
        message="音频已导入，正在后台转写",
    )
