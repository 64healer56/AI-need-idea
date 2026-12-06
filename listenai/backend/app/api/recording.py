"""
录音控制 API（第三、四、五阶段串联）
start / pause / resume / stop / status
停止后自动执行：ASR 完整转写 → LLM 逐句翻译 → 写入数据库
"""
from __future__ import annotations

import asyncio
import json
import threading
from datetime import datetime

from fastapi import APIRouter, Depends, BackgroundTasks
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, delete

from app.database import get_db, AsyncSessionLocal
from app.models import Recording, Segment, Setting, User
from app.schemas import RecordingStartRequest, APIResponse
from app.auth import get_current_user, set_user_llm, reset_user_llm
from app.services.audio_capture import capture_service
from app.services.asr_service import (
    asr_service, IncrementalTranscriber, ASR_PRESETS, DEFAULT_PRESET,
)
from app.services.translation import translation_service
from app.config import settings

router = APIRouter(prefix="/api/recording", tags=["录音控制"])

# 增量转写器（全局，订阅音频块）
_incremental: IncrementalTranscriber | None = None
# 实时字幕回调（WebSocket 管理器会注册到这里）
_realtime_callbacks: list = []


def register_realtime_callback(cb) -> None:
    _realtime_callbacks.append(cb)


def _on_segments(segments) -> None:
    """增量转写结果推送给所有 WebSocket 客户端"""
    for cb in _realtime_callbacks:
        try:
            cb([{
                "seq": s.seq,
                "start_ms": s.start_ms,
                "end_ms": s.end_ms,
                "text_en": s.text,
                "speaker": s.speaker,
            } for s in segments])
        except Exception:
            pass


@router.post("/start", response_model=APIResponse)
async def start_recording(
    req: RecordingStartRequest,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """开始录音：创建数据库记录 + 启动采集线程"""
    rec = Recording(
        owner_id=user.id,
        title=req.title or f"听力记录 {datetime.now().strftime('%m-%d %H:%M')}",
        source=req.source,
        status="recording",
        started_at=datetime.now(),
    )
    db.add(rec)
    await db.flush()
    rec_id = rec.id

    # 启动增量转写器
    global _incremental
    asr_service.reset_counter()
    _incremental = IncrementalTranscriber(asr_service, on_segments=_on_segments)
    _incremental.start()

    # 注册音频块回调（一次性注册，避免重复）
    if not getattr(capture_service, "_asr_registered", False):
        capture_service.on_chunk(_incremental.feed)
        capture_service._asr_registered = True

    try:
        capture_service.start(recording_id=rec_id, source=req.source)
    except RuntimeError as e:
        rec.status = "failed"
        await db.commit()
        return APIResponse(code=400, data=None, message=str(e))

    await db.commit()
    return APIResponse(data={
        "recording_id": rec_id,
        "status": capture_service.status(),
    })


@router.post("/pause", response_model=APIResponse)
async def pause_recording():
    capture_service.pause()
    return APIResponse(data=capture_service.status(), message="已暂停")


@router.post("/resume", response_model=APIResponse)
async def resume_recording():
    capture_service.resume()
    return APIResponse(data=capture_service.status(), message="已继续")


@router.get("/status", response_model=APIResponse)
async def get_status():
    status = capture_service.status()
    session = capture_service.session
    if session:
        status["title"] = None
    return APIResponse(data=status)


@router.post("/stop", response_model=APIResponse)
async def stop_recording(background_tasks: BackgroundTasks, db: AsyncSession = Depends(get_db)):
    """
    结束录音：停止采集 → 后台执行 ASR + 翻译 → 返回 recording_id。
    前端可通过轮询 GET /api/recordings/{id} 查看处理进度。
    """
    session = capture_service.stop()
    if not session:
        return APIResponse(code=400, message="没有正在进行的录音")

    rec_id = session.recording_id
    audio_path = capture_service.get_audio_file()

    # 停止增量转写器
    if _incremental:
        _incremental.stop()

    # 更新数据库状态
    result = await db.execute(select(Recording).where(Recording.id == rec_id))
    rec = result.scalar_one_or_none()
    if rec:
        rec.status = "processing"
        rec.duration_ms = session.accumulated_ms
        rec.ended_at = datetime.now()
        rec.audio_path = audio_path
        rec.audio_format = "wav"
        await db.commit()

    # 后台执行转写与翻译
    if audio_path:
        background_tasks.add_task(process_recording, rec_id, audio_path)

    capture_service.reset()
    return APIResponse(data={
        "recording_id": rec_id,
        "duration_ms": session.accumulated_ms,
        "audio_path": audio_path,
    }, message="录音已结束，正在后台转写与翻译")


async def _current_preset(rec_id: int | None = None) -> str:
    """读取用户选择的转写速度档位（设置页可改）"""
    owner_id = 0
    if rec_id:
        async with AsyncSessionLocal() as db:
            rec = await db.get(Recording, rec_id)
            owner_id = rec.owner_id or 0 if rec else 0
    async with AsyncSessionLocal() as db:
        result = await db.execute(
            select(Setting).where(Setting.owner_id == owner_id, Setting.key == "asr_preset")
        )
        row = result.scalar_one_or_none()
    if not row:
        return DEFAULT_PRESET
    try:
        value = json.loads(row.value_json)
    except Exception:
        value = row.value_json
    return value if value in ASR_PRESETS else DEFAULT_PRESET


async def recover_stale_recordings() -> None:
    """
    服务启动时清理上次退出遗留的 processing 记录。

    FastAPI BackgroundTasks 运行在进程内，关闭服务会直接中断转写；
    若不清理，前端会永远停在 "Transcribing..."。
    """
    async with AsyncSessionLocal() as db:
        result = await db.execute(
            select(Recording).where(Recording.status.in_(["processing", "recording"]))
        )
        stale = result.scalars().all()
        for rec in stale:
            rec.status = "failed"
            rec.error_message = "服务重启导致后台转写中断，请点击「重新转写」。"
            rec.progress = 0
        if stale:
            await db.commit()
            print(f"[恢复] 已标记 {len(stale)} 条中断的记录为失败", flush=True)


async def process_recording(rec_id: int, audio_path: str, preset: str | None = None) -> None:
    """后台任务：ASR 转写 → LLM 翻译 → 写库（支持进度上报与失败原因）

    BackgroundTasks 不继承请求的 contextvar，因此这里按录音归属加载用户，
    显式设置该用户的 LLM 配置，确保翻译用的是"谁的 Key"。
    """
    loop = asyncio.get_running_loop()
    llm_token = None
    try:
        async with AsyncSessionLocal() as udb:
            rec_row = await udb.get(Recording, rec_id)
            if rec_row and rec_row.owner_id:
                owner = await udb.get(User, rec_row.owner_id)
                if owner:
                    llm_token = set_user_llm(owner)
    except Exception:
        pass

    chosen = preset or await _current_preset(rec_id)
    cfg = ASR_PRESETS.get(chosen, ASR_PRESETS[DEFAULT_PRESET])

    def report_progress(pct: int) -> None:
        """从 ASR 工作线程把进度写回数据库，供前端轮询显示"""
        async def _save() -> None:
            async with AsyncSessionLocal() as pdb:
                rec = await pdb.get(Recording, rec_id)
                if rec:
                    rec.progress = pct
                    await pdb.commit()
        try:
            asyncio.run_coroutine_threadsafe(_save(), loop).result(timeout=5)
        except Exception:
            pass

    print(f"[处理] rec_id={rec_id}, 档位={chosen}({cfg['label']}), "
          f"模型={cfg['model']}, beam={cfg['beam_size']}", flush=True)
    try:
        # ASR（CPU 推理较慢，放线程池避免阻塞事件循环）
        segments = await loop.run_in_executor(
            None,
            lambda: asr_service.transcribe_file(
                audio_path, preset=chosen, on_progress=report_progress
            ),
        )
        print(f"[处理] ASR 完成，{len(segments)} 个句子", flush=True)

        async with AsyncSessionLocal() as db:
            rec = await db.get(Recording, rec_id)
            if not rec:
                print(f"[处理] 找不到录音记录 rec_id={rec_id}", flush=True)
                return

            # 重新转写时先清掉旧句子，避免重复
            await db.execute(delete(Segment).where(Segment.recording_id == rec_id))
            db.add_all([
                Segment(
                    owner_id=rec.owner_id,
                    recording_id=rec_id,
                    seq=seg.seq,
                    start_ms=seg.start_ms,
                    end_ms=seg.end_ms,
                    text_en=seg.text,
                    speaker=seg.speaker,
                    words_json=seg.words_json,
                )
                for seg in segments
            ])
            rec.segment_count = len(segments)
            rec.progress = 100
            rec.error_message = None
            await db.commit()

            # LLM 翻译（用当前用户自己的 Key，未配置则跳过）
            if segments and llm_client.available:
                try:
                    print("[处理] 开始 LLM 翻译...", flush=True)
                    seg_dicts = [{"text_en": s.text} for s in segments]
                    translations = await loop.run_in_executor(
                        None, lambda: translation_service.translate_segments(seg_dicts)
                    )
                    result = await db.execute(
                        select(Segment).where(Segment.recording_id == rec_id).order_by(Segment.seq)
                    )
                    for db_seg, tr in zip(result.scalars().all(), translations):
                        db_seg.text_zh = tr.text_zh
                    rec.translation_status = "done"
                    await db.commit()
                except Exception as e:
                    print(f"[翻译失败] {e}", flush=True)
                    rec.translation_status = "failed"
                    await db.commit()
            else:
                rec.translation_status = "pending"
                await db.commit()

            rec.status = "completed"
            await db.commit()

        for cb in _realtime_callbacks:
            try:
                cb([{"type": "processing_done", "recording_id": rec_id}])
            except Exception:
                pass

    except Exception as e:
        print(f"[录音处理失败] {type(e).__name__}: {e}", flush=True)
        async with AsyncSessionLocal() as db:
            rec = await db.get(Recording, rec_id)
            if rec:
                rec.status = "failed"
                rec.error_message = f"{type(e).__name__}: {e}"
                await db.commit()
    finally:
        if llm_token is not None:
            reset_user_llm(llm_token)
