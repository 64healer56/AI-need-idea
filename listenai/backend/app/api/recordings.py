"""历史录音管理 API（第七阶段）：列表/详情/重命名/删除/导出/重新翻译"""
from __future__ import annotations

import mimetypes
import os
from datetime import datetime

from fastapi import APIRouter, Depends, BackgroundTasks, HTTPException
from fastapi.responses import FileResponse
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, delete, or_

from app.database import get_db
from app.models import Recording, Segment, Word, Practice, User
from app.schemas import RecordingRenameRequest, APIResponse
from app.auth import get_current_user, owned
from app.config import AUDIO_DIR


async def get_owned_recording(db: AsyncSession, rec_id: int, user: User) -> Recording:
    """取当前用户拥有的录音，否则 404（不泄露他人数据是否存在）"""
    result = await db.execute(
        select(Recording).where(owned(Recording, user, Recording.id == rec_id))
    )
    rec = result.scalar_one_or_none()
    if not rec:
        raise HTTPException(status_code=404, detail="录音记录不存在")
    return rec

router = APIRouter(prefix="/api/recordings", tags=["历史记录"])


@router.get("", response_model=APIResponse)
async def list_recordings(
    q: str = "",
    skip: int = 0,
    limit: int = 50,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """录音列表，支持标题搜索（仅当前用户）"""
    query = select(Recording).where(owned(Recording, user)).order_by(Recording.created_at.desc())
    if q:
        query = query.where(Recording.title.contains(q))
    query = query.offset(skip).limit(limit)
    result = await db.execute(query)
    recordings = result.scalars().all()
    return APIResponse(data=[r.to_dict() for r in recordings])


@router.get("/{rec_id}", response_model=APIResponse)
async def get_recording(
    rec_id: int,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """录音详情（含逐句转写与翻译）"""
    rec = await get_owned_recording(db, rec_id, user)

    seg_result = await db.execute(
        select(Segment).where(Segment.recording_id == rec_id).order_by(Segment.seq)
    )
    segments = seg_result.scalars().all()

    data = rec.to_dict()
    data["segments"] = [s.to_dict() for s in segments]
    return APIResponse(data=data)


@router.patch("/{rec_id}", response_model=APIResponse)
async def rename_recording(
    rec_id: int, req: RecordingRenameRequest,
    db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user),
):
    rec = await get_owned_recording(db, rec_id, user)
    rec.title = req.title
    rec.updated_at = datetime.now()
    await db.commit()
    return APIResponse(data=rec.to_dict(), message="已重命名")


@router.delete("/{rec_id}", response_model=APIResponse)
async def delete_recording(
    rec_id: int, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user),
):
    """删除记录及其关联的音频文件、句子、单词、练习"""
    rec = await get_owned_recording(db, rec_id, user)
    audio_path = rec.audio_path
    # 级联删除关联数据
    await db.execute(delete(Word).where(Word.recording_id == rec_id))
    await db.execute(delete(Practice).where(Practice.recording_id == rec_id))
    await db.execute(delete(Segment).where(Segment.recording_id == rec_id))
    await db.execute(delete(Recording).where(Recording.id == rec_id))
    await db.commit()

    # 删除音频文件
    if audio_path and os.path.exists(audio_path):
        try:
            os.remove(audio_path)
        except Exception:
            pass

    return APIResponse(message="已删除")


@router.get("/{rec_id}/audio")
async def get_audio(
    rec_id: int, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user),
):
    """获取录音音频文件（支持前端播放与句子跳转）"""
    rec = await get_owned_recording(db, rec_id, user)
    if not rec.audio_path or not os.path.exists(rec.audio_path):
        raise HTTPException(status_code=404, detail="音频文件不存在")
    # 按真实扩展名返回 MIME；旧版写死 audio/wav 会让 MP3/FLAC 在部分浏览器无法播放
    media_type = mimetypes.guess_type(rec.audio_path)[0] or "audio/wav"
    # FileResponse 支持 Range 请求，长音频可拖动进度、从任意句子时间点开始播放
    return FileResponse(rec.audio_path, media_type=media_type)


@router.patch("/{rec_id}/segments/{seg_id}", response_model=APIResponse)
async def update_segment(
    rec_id: int, seg_id: int,
    text_en: str | None = None,
    text_zh: str | None = None,
    is_favorite: bool | None = None,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """更新句子（编辑翻译、收藏）"""
    await get_owned_recording(db, rec_id, user)
    result = await db.execute(
        select(Segment).where(Segment.id == seg_id, Segment.recording_id == rec_id)
    )
    seg = result.scalar_one_or_none()
    if not seg:
        raise HTTPException(status_code=404, detail="句子不存在")
    if text_en is not None:
        seg.text_en = text_en
    if text_zh is not None:
        seg.text_zh = text_zh
    if is_favorite is not None:
        seg.is_favorite = is_favorite
    await db.commit()
    return APIResponse(data=seg.to_dict())


@router.post("/{rec_id}/reprocess", response_model=APIResponse)
async def reprocess_recording(
    rec_id: int,
    background_tasks: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """重新转写（用于服务重启中断或转写失败的记录，无需重新上传音频）"""
    from app.api.recording import process_recording

    rec = await get_owned_recording(db, rec_id, user)
    if not rec.audio_path or not os.path.exists(rec.audio_path):
        raise HTTPException(status_code=400, detail="音频文件不存在，无法重新转写")

    await db.execute(delete(Segment).where(Segment.recording_id == rec_id))
    rec.status = "processing"
    rec.progress = 0
    rec.error_message = None
    rec.segment_count = 0
    rec.translation_status = "pending"
    rec.updated_at = datetime.now()
    await db.commit()

    background_tasks.add_task(process_recording, rec_id, rec.audio_path)
    return APIResponse(message="已重新提交转写任务")


@router.post("/{rec_id}/retranslate", response_model=APIResponse)
async def retranslate(
    rec_id: int, background_tasks: BackgroundTasks,
    db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user),
):
    """重新翻译整条录音"""
    from app.services.translation import translation_service
    from app.services.llm_client import LLMError

    await get_owned_recording(db, rec_id, user)
    result = await db.execute(
        select(Segment).where(Segment.recording_id == rec_id).order_by(Segment.seq)
    )
    segments = result.scalars().all()
    if not segments:
        raise HTTPException(status_code=400, detail="没有可翻译的句子")

    try:
        translations = translation_service.translate_segments(
            [{"text_en": s.text_en} for s in segments]
        )
        for seg, tr in zip(segments, translations):
            seg.text_zh = tr.text_zh
        rec_result = await db.execute(select(Recording).where(Recording.id == rec_id))
        rec = rec_result.scalar_one_or_none()
        if rec:
            rec.translation_status = "done"
        await db.commit()
        return APIResponse(message="重新翻译完成")
    except LLMError as e:
        return APIResponse(code=400, message=str(e))
