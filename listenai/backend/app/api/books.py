"""书本 API：以书本内容为依据的 AI 辅助学习、习题、完成度进度"""
from __future__ import annotations

import json
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, delete
from sqlalchemy.orm import selectinload

from app.database import get_db
from app.models import Book, BookChapter, BookPractice, User
from app.schemas import (
    APIResponse, BookCreateRequest, BookChapterUpdateRequest,
    BookPracticeAnswerRequest,
)
from app.auth import get_current_user, owned
from app.services.learning_service import learning_service
from app.services.llm_client import LLMError

router = APIRouter(prefix="/api/books", tags=["书本学习"])


async def _load_book(db: AsyncSession, book_id: int, user: User) -> Book:
    result = await db.execute(
        select(Book)
        .options(selectinload(Book.chapters))
        .where(owned(Book, user, Book.id == book_id))
    )
    book = result.scalar_one_or_none()
    if not book:
        raise HTTPException(status_code=404, detail="书本不存在")
    return book


@router.get("", response_model=APIResponse)
async def list_books(db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)):
    result = await db.execute(
        select(Book).where(owned(Book, user)).options(selectinload(Book.chapters)).order_by(Book.created_at.desc())
    )
    return APIResponse(data=[b.to_dict() for b in result.scalars().all()])


@router.post("", response_model=APIResponse)
async def create_book(req: BookCreateRequest, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)):
    book = Book(owner_id=user.id, title=req.title[:200], author=req.author, description=req.description)
    for i, ch in enumerate(req.chapters):
        book.chapters.append(BookChapter(owner_id=user.id, seq=i, title=ch.title[:200], content=ch.content))
    db.add(book)
    await db.flush()
    await db.refresh(book, attribute_names=["chapters"])
    return APIResponse(data=book.to_dict(), message="书本已添加")


@router.get("/{book_id}", response_model=APIResponse)
async def get_book(book_id: int, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)):
    book = await _load_book(db, book_id, user)
    pr = await db.execute(
        select(BookPractice).where(BookPractice.book_id == book_id).order_by(BookPractice.id)
    )
    practices = pr.scalars().all()
    data = book.to_dict()
    data["chapters"] = [c.to_dict() for c in book.chapters]
    data["practices"] = [p.to_dict() for p in practices]
    return APIResponse(data=data)


@router.delete("/{book_id}", response_model=APIResponse)
async def delete_book(book_id: int, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)):
    book = await _load_book(db, book_id, user)
    await db.delete(book)
    await db.commit()
    return APIResponse(message="书本已删除")


@router.post("/{book_id}/chapters", response_model=APIResponse)
async def add_chapter(
    book_id: int,
    req: BookCreateRequest,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """追加章节：复用 BookCreateRequest，取 chapters 字段"""
    book = await _load_book(db, book_id, user)
    if not req.chapters:
        raise HTTPException(status_code=400, detail="没有章节内容")
    start = len(book.chapters)
    for i, ch in enumerate(req.chapters):
        book.chapters.append(BookChapter(owner_id=user.id, seq=start + i, title=ch.title[:200], content=ch.content))
    await db.flush()
    return APIResponse(data=book.to_dict(), message="章节已添加")


@router.patch("/{book_id}/chapters/{chapter_id}", response_model=APIResponse)
async def update_chapter(
    book_id: int, chapter_id: int,
    req: BookChapterUpdateRequest,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    result = await db.execute(
        select(BookChapter).where(owned(BookChapter, user), BookChapter.id == chapter_id, BookChapter.book_id == book_id)
    )
    ch = result.scalar_one_or_none()
    if not ch:
        raise HTTPException(status_code=404, detail="章节不存在")
    if req.title is not None:
        ch.title = req.title[:200]
    if req.content is not None:
        ch.content = req.content
        ch.analysis_json = None  # 原文改了，旧分析失效
    if req.status is not None:
        ch.status = req.status
    ch.updated_at = datetime.now()
    await db.commit()
    return APIResponse(data=ch.to_dict(), message="章节已更新")


@router.delete("/{book_id}/chapters/{chapter_id}", response_model=APIResponse)
async def delete_chapter(
    book_id: int, chapter_id: int,
    db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user),
):
    result = await db.execute(
        select(BookChapter).where(owned(BookChapter, user), BookChapter.id == chapter_id, BookChapter.book_id == book_id)
    )
    ch = result.scalar_one_or_none()
    if not ch:
        raise HTTPException(status_code=404, detail="章节不存在")
    await db.delete(ch)
    await db.commit()
    return APIResponse(message="章节已删除")


@router.post("/{book_id}/chapters/{chapter_id}/analyze", response_model=APIResponse)
async def analyze_chapter(
    book_id: int, chapter_id: int,
    db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user),
):
    """以该章节原文为依据：AI 拆解长难句/语法/口语表达，结果持久保存"""
    result = await db.execute(
        select(BookChapter).where(owned(BookChapter, user), BookChapter.id == chapter_id, BookChapter.book_id == book_id)
    )
    ch = result.scalar_one_or_none()
    if not ch:
        raise HTTPException(status_code=404, detail="章节不存在")
    try:
        analysis = learning_service.analyze_book_chapter(ch.title, ch.content)
        ch.analysis_json = json.dumps(analysis, ensure_ascii=False)
        ch.status = "analyzing"
        ch.updated_at = datetime.now()
        await db.commit()
        return APIResponse(data=analysis, message="AI 拆解完成")
    except LLMError as e:
        return APIResponse(code=400, message=str(e))


@router.post("/{book_id}/chapters/{chapter_id}/practice", response_model=APIResponse)
async def generate_chapter_practice(
    book_id: int, chapter_id: int,
    db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user),
):
    """以该章节原文为依据生成习题并保存"""
    result = await db.execute(
        select(BookChapter).where(owned(BookChapter, user), BookChapter.id == chapter_id, BookChapter.book_id == book_id)
    )
    ch = result.scalar_one_or_none()
    if not ch:
        raise HTTPException(status_code=404, detail="章节不存在")
    try:
        items = learning_service.generate_book_practices(ch.title, ch.content)
        await db.execute(delete(BookPractice).where(BookPractice.chapter_id == chapter_id))
        for p in items:
            db.add(BookPractice(
                owner_id=user.id,
                book_id=book_id,
                chapter_id=chapter_id,
                type=p.get("type", "choice"),
                question=p.get("question", ""),
                options_json=json.dumps(p.get("options", []), ensure_ascii=False),
                answer=str(p.get("answer", "")),
                explanation=p.get("explanation"),
            ))
        ch.practice_count = len(items)
        ch.updated_at = datetime.now()
        await db.commit()
        return APIResponse(data=[p.to_dict() for p in (
            await db.execute(select(BookPractice).where(BookPractice.chapter_id == chapter_id))
        ).scalars().all()], message=f"已生成 {len(items)} 道习题")
    except LLMError as e:
        return APIResponse(code=400, message=str(e))


@router.get("/{book_id}/practices", response_model=APIResponse)
async def list_book_practices(
    book_id: int, chapter_id: int | None = None,
    db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user),
):
    query = select(BookPractice).where(owned(BookPractice, user), BookPractice.book_id == book_id)
    if chapter_id:
        query = query.where(BookPractice.chapter_id == chapter_id)
    result = await db.execute(query.order_by(BookPractice.id))
    return APIResponse(data=[p.to_dict() for p in result.scalars().all()])


@router.post("/{book_id}/practices/{practice_id}/answer", response_model=APIResponse)
async def answer_practice(
    book_id: int, practice_id: int,
    req: BookPracticeAnswerRequest,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """提交答案，立即判定对错（不依赖 LLM）"""
    result = await db.execute(
        select(BookPractice).where(owned(BookPractice, user), BookPractice.id == practice_id, BookPractice.book_id == book_id)
    )
    p = result.scalar_one_or_none()
    if not p:
        raise HTTPException(status_code=404, detail="习题不存在")
    given = req.answer.strip()
    correct = given.upper() == p.answer.strip().upper() if p.type == "choice" else given.lower() == p.answer.strip().lower()
    p.user_answer = req.answer
    p.is_correct = correct
    await db.commit()
    return APIResponse(data={"correct": correct, "answer": p.answer, "explanation": p.explanation},
                       message="回答正确" if correct else "回答错误")


@router.post("/{book_id}/chapters/{chapter_id}/complete", response_model=APIResponse)
async def toggle_chapter_complete(
    book_id: int, chapter_id: int,
    db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user),
):
    """切换章节完成状态，驱动书本完成度进度条"""
    result = await db.execute(
        select(BookChapter).where(owned(BookChapter, user), BookChapter.id == chapter_id, BookChapter.book_id == book_id)
    )
    ch = result.scalar_one_or_none()
    if not ch:
        raise HTTPException(status_code=404, detail="章节不存在")
    ch.status = "pending" if ch.status == "completed" else "completed"
    ch.updated_at = datetime.now()
    await db.commit()
    book = await _load_book(db, book_id, user)
    return APIResponse(data=book.to_dict(), message="进度已更新")
