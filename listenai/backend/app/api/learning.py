"""AI 学习 API（第六阶段）：生词、语法分析、总结、练习题"""
from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, delete

from app.database import get_db
from app.models import Recording, Segment, Word, Practice, User
from app.schemas import APIResponse, WordUpdateRequest
from app.auth import get_current_user, owned
from app.services.learning_service import learning_service
from app.services.translation import translation_service
from app.services.llm_client import LLMError

router = APIRouter(prefix="/api", tags=["AI学习"])


async def _get_segments(rec_id: int, db: AsyncSession, user: User) -> list[dict]:
    result = await db.execute(
        select(Segment).where(
            owned(Segment, user), Segment.recording_id == rec_id
        ).order_by(Segment.seq)
    )
    segments = result.scalars().all()
    return [s.to_dict() for s in segments]


async def _check_recording(db: AsyncSession, rec_id: int, user: User) -> None:
    """仅允许访问自己的录音，否则 404"""
    from fastapi import HTTPException
    result = await db.execute(
        select(Recording).where(owned(Recording, user, Recording.id == rec_id))
    )
    if not result.scalar_one_or_none():
        raise HTTPException(status_code=404, detail="录音记录不存在")


@router.post("/learning/analyze/{rec_id}", response_model=APIResponse)
async def analyze_recording(
    rec_id: int, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user),
):
    """生成生词本 + 语法分析 + AI 总结（基于真实转写内容）"""
    await _check_recording(db, rec_id, user)
    segments = await _get_segments(rec_id, db, user)
    if not segments:
        return APIResponse(code=400, message="该录音还没有转写内容")

    result: dict = {}

    # 生词提取（无需 LLM 也能出词频）
    vocab = learning_service.extract_vocabulary(segments)
    await db.execute(delete(Word).where(Word.recording_id == rec_id))
    for w in vocab:
        db.add(Word(
            owner_id=user.id,
            word=w["word"], phonetic=w.get("phonetic"), pos=w.get("pos"),
            meaning=w.get("meaning"), context=w.get("context"),
            frequency=w["frequency"], recording_id=rec_id,
            segment_id=segments[0]["id"] if segments else None,
        ))
    result["vocabulary"] = vocab

    # 语法分析与总结（需 LLM）
    try:
        result["sentence_analysis"] = learning_service.analyze_sentences(segments)
    except LLMError as e:
        result["sentence_analysis"] = {"error": str(e)}

    try:
        summary = learning_service.generate_summary(segments)
        result["summary"] = summary
        rec_result = await db.execute(select(Recording).where(Recording.id == rec_id))
        rec = rec_result.scalar_one_or_none()
        if rec:
            rec.summary = summary
    except LLMError as e:
        result["summary"] = {"error": str(e)}

    await db.commit()
    return APIResponse(data=result)


@router.post("/learning/grammar/{rec_id}", response_model=APIResponse)
async def grammar_breakdown(
    rec_id: int, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user),
):
    """长难句结构与口语表达拆解：基于该录音的真实转写内容"""
    await _check_recording(db, rec_id, user)
    segments = await _get_segments(rec_id, db, user)
    if not segments:
        return APIResponse(code=400, message="该录音还没有转写内容")
    try:
        result = learning_service.analyze_sentences(segments)
        return APIResponse(data=result, message="拆解完成")
    except LLMError as e:
        return APIResponse(code=400, message=str(e))


@router.post("/learning/practice/{rec_id}", response_model=APIResponse)
async def generate_practice(
    rec_id: int, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user),
):
    """生成听力练习题"""
    await _check_recording(db, rec_id, user)
    segments = await _get_segments(rec_id, db, user)
    if not segments:
        return APIResponse(code=400, message="该录音还没有转写内容")
    try:
        practices = learning_service.generate_practices(segments)
        await db.execute(delete(Practice).where(Practice.recording_id == rec_id))
        import json
        for p in practices:
            db.add(Practice(
                owner_id=user.id,
                recording_id=rec_id,
                type=p.get("type", "choice"),
                question=p.get("question", ""),
                options_json=json.dumps(p.get("options", []), ensure_ascii=False),
                answer=p.get("answer", ""),
                explanation=p.get("explanation"),
                segment_id=segments[0]["id"] if segments else None,
            ))
        await db.commit()
        return APIResponse(data=practices)
    except LLMError as e:
        return APIResponse(code=400, message=str(e))


@router.get("/learning/practices/{rec_id}", response_model=APIResponse)
async def list_practices(
    rec_id: int, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user),
):
    await _check_recording(db, rec_id, user)
    result = await db.execute(
        select(Practice).where(owned(Practice, user), Practice.recording_id == rec_id)
    )
    practices = result.scalars().all()
    return APIResponse(data=[p.to_dict() for p in practices])


@router.get("/words", response_model=APIResponse)
async def list_words(
    mastered: bool | None = None,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """单词本列表（仅当前用户）"""
    query = select(Word).where(owned(Word, user)).order_by(Word.frequency.desc())
    if mastered is not None:
        query = query.where(Word.mastered == mastered)
    result = await db.execute(query)
    words = result.scalars().all()
    return APIResponse(data=[w.to_dict() for w in words])


@router.patch("/words/{word_id}", response_model=APIResponse)
async def update_word(
    word_id: int, req: WordUpdateRequest,
    db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user),
):
    result = await db.execute(
        select(Word).where(owned(Word, user), Word.id == word_id)
    )
    word = result.scalar_one_or_none()
    if not word:
        from fastapi import HTTPException
        raise HTTPException(status_code=404, detail="单词不存在")
    if req.mastered is not None:
        word.mastered = req.mastered
    if req.meaning is not None:
        word.meaning = req.meaning
    await db.commit()
    return APIResponse(data=word.to_dict())


@router.post("/words/explain", response_model=APIResponse)
async def explain_word(
    term: str | None = None,
    word: str | None = None,
    context: str = "",
    force_ai: bool = False,
    db: AsyncSession = Depends(get_db),
):
    """查询单词 / 短语 / 固定搭配 / 习语。

    term 为新的通用参数；word 为旧客户端兼容参数。二者取其一。
    """
    query = (term or word or "").strip()
    if not query:
        return APIResponse(code=400, message="查询内容不能为空")
    try:
        info = translation_service.explain_term(query, context, force_ai=force_ai)
        return APIResponse(data=info)
    except LLMError as e:
        return APIResponse(code=400, message=str(e))
