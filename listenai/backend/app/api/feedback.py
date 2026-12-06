"""反馈导出 API：只返回当前账号的聚合统计，不含音频、字幕原文或 LLM Key。"""
from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func

from app.database import get_db
from app.auth import get_current_user, owned
from app.models import (
    User, Recording, Segment, Word, Practice,
    Book, BookChapter, BookPractice,
)
from app.schemas import APIResponse

router = APIRouter(prefix="/api/feedback", tags=["反馈"])


@router.get("/stats", response_model=APIResponse)
async def feedback_stats(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """返回可用于反馈文件的学习统计（仅数量，不包含任何原文内容）。"""

    async def count(model, *conditions) -> int:
        stmt = select(func.count()).select_from(model).where(owned(model, user), *conditions)
        return int((await db.execute(stmt)).scalar_one() or 0)

    duration_ms = (
        await db.execute(
            select(func.coalesce(func.sum(Recording.duration_ms), 0)).where(
                owned(Recording, user)
            )
        )
    ).scalar_one() or 0

    data = {
        "recordings": await count(Recording),
        "completed_recordings": await count(Recording, Recording.status == "completed"),
        "audio_minutes": round(int(duration_ms) / 60000, 1),
        "segments": await count(Segment),
        "favorite_segments": await count(Segment, Segment.is_favorite.is_(True)),
        "words": await count(Word),
        "mastered_words": await count(Word, Word.mastered.is_(True)),
        "practices": await count(Practice),
        "books": await count(Book),
        "chapters": await count(BookChapter),
        "completed_chapters": await count(BookChapter, BookChapter.status == "completed"),
        "book_practices": await count(BookPractice),
        "correct_book_practices": await count(BookPractice, BookPractice.is_correct.is_(True)),
        "llm_configured": bool((user.llm_api_key or "").strip()),
        "llm_model": user.llm_model,
    }
    return APIResponse(data=data, message="统计已就绪")
