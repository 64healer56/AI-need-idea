"""
ListenAI 数据库 ORM 模型（SQLAlchemy 2.0 声明式）
一次录音 = 一条 Recording；录音内的每一句 = 一条 Segment。
"""
from __future__ import annotations

import json
from datetime import datetime
from sqlalchemy import (
    String, Integer, Float, Boolean, Text, DateTime, ForeignKey, Index, JSON
)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship


class Base(DeclarativeBase):
    pass


class User(Base):
    """用户账号：每人独立数据空间 + 独立 LLM 配置"""
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    username: Mapped[str] = mapped_column(String(50), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(200))
    display_name: Mapped[str | None] = mapped_column(String(50), nullable=True)
    # 每个用户自己的 LLM 配置（为空则回退到后端 .env 全局配置）
    llm_base_url: Mapped[str | None] = mapped_column(String(300), nullable=True)
    llm_api_key: Mapped[str | None] = mapped_column(String(300), nullable=True)
    llm_model: Mapped[str | None] = mapped_column(String(100), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.now)

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "username": self.username,
            "display_name": self.display_name or self.username,
            "llm_configured": bool((self.llm_api_key or "").strip()),
            "llm_model": self.llm_model,
            "llm_base_url": self.llm_base_url,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }


class Recording(Base):
    """一次录音 = 一条学习记录"""
    __tablename__ = "recordings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    owner_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)  # 数据归属用户
    title: Mapped[str] = mapped_column(String(200), default="未命名听力")
    source: Mapped[str] = mapped_column(String(20), default="system")  # mic/system/both
    status: Mapped[str] = mapped_column(String(20), default="recording")  # recording/paused/processing/completed/failed
    started_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.now)
    ended_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    duration_ms: Mapped[int] = mapped_column(Integer, default=0)
    audio_path: Mapped[str | None] = mapped_column(String(500), nullable=True)
    audio_format: Mapped[str] = mapped_column(String(10), default="wav")
    segment_count: Mapped[int] = mapped_column(Integer, default=0)
    progress: Mapped[int] = mapped_column(Integer, default=0)  # 转写进度 0-100
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)  # 失败原因
    summary: Mapped[str | None] = mapped_column(Text, nullable=True)  # AI 学习总结
    translation_status: Mapped[str] = mapped_column(String(20), default="pending")  # pending/done/failed
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.now)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.now, onupdate=datetime.now)

    segments: Mapped[list["Segment"]] = relationship(
        back_populates="recording", cascade="all, delete-orphan", order_by="Segment.seq"
    )
    words: Mapped[list["Word"]] = relationship(
        back_populates="recording", cascade="all, delete-orphan"
    )
    practices: Mapped[list["Practice"]] = relationship(
        back_populates="recording", cascade="all, delete-orphan"
    )

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "title": self.title,
            "source": self.source,
            "status": self.status,
            "started_at": self.started_at.isoformat() if self.started_at else None,
            "ended_at": self.ended_at.isoformat() if self.ended_at else None,
            "duration_ms": self.duration_ms,
            "audio_path": self.audio_path,
            "segment_count": self.segment_count,
            "progress": self.progress or 0,
            "error_message": self.error_message,
            "translation_status": self.translation_status,
            "summary": self.summary,
        }


class Segment(Base):
    """逐句转写与翻译"""
    __tablename__ = "segments"
    __table_args__ = (
        Index("ix_segments_recording_seq", "recording_id", "seq"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    owner_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    recording_id: Mapped[int] = mapped_column(Integer, ForeignKey("recordings.id", ondelete="CASCADE"))
    seq: Mapped[int] = mapped_column(Integer, default=0)
    start_ms: Mapped[int] = mapped_column(Integer, default=0)
    end_ms: Mapped[int] = mapped_column(Integer, default=0)
    text_en: Mapped[str] = mapped_column(Text, default="")
    text_zh: Mapped[str | None] = mapped_column(Text, nullable=True)
    speaker: Mapped[str | None] = mapped_column(String(30), nullable=True)
    is_favorite: Mapped[bool] = mapped_column(Boolean, default=False)
    words_json: Mapped[str | None] = mapped_column(Text, nullable=True)  # 词级时间戳 JSON
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.now)

    recording: Mapped[Recording] = relationship(back_populates="segments")

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "seq": self.seq,
            "start_ms": self.start_ms,
            "end_ms": self.end_ms,
            "text_en": self.text_en,
            "text_zh": self.text_zh,
            "speaker": self.speaker,
            "is_favorite": self.is_favorite,
        }


class Word(Base):
    """单词本条目"""
    __tablename__ = "words"
    __table_args__ = (
        Index("ix_words_word", "word"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    owner_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    word: Mapped[str] = mapped_column(String(100))
    phonetic: Mapped[str | None] = mapped_column(String(100), nullable=True)
    pos: Mapped[str | None] = mapped_column(String(50), nullable=True)  # 词性
    meaning: Mapped[str | None] = mapped_column(Text, nullable=True)
    example: Mapped[str | None] = mapped_column(Text, nullable=True)
    context: Mapped[str | None] = mapped_column(Text, nullable=True)  # 原句上下文
    frequency: Mapped[int] = mapped_column(Integer, default=1)
    recording_id: Mapped[int | None] = mapped_column(Integer, ForeignKey("recordings.id", ondelete="CASCADE"), nullable=True)
    segment_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    mastered: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.now)

    recording: Mapped[Recording | None] = relationship(back_populates="words")

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "word": self.word,
            "phonetic": self.phonetic,
            "pos": self.pos,
            "meaning": self.meaning,
            "example": self.example,
            "context": self.context,
            "frequency": self.frequency,
            "recording_id": self.recording_id,
            "mastered": self.mastered,
        }


class Practice(Base):
    """听力练习题"""
    __tablename__ = "practices"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    owner_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    recording_id: Mapped[int] = mapped_column(Integer, ForeignKey("recordings.id", ondelete="CASCADE"))
    type: Mapped[str] = mapped_column(String(20))  # choice / blank / dictation
    question: Mapped[str] = mapped_column(Text)
    options_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    answer: Mapped[str] = mapped_column(Text)
    explanation: Mapped[str | None] = mapped_column(Text, nullable=True)
    segment_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.now)

    recording: Mapped[Recording] = relationship(back_populates="practices")

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "type": self.type,
            "question": self.question,
            "options": self.options_json,
            "answer": self.answer,
            "explanation": self.explanation,
            "segment_id": self.segment_id,
        }


class Book(Base):
    """书本（语法解析用）：一本书 = 多个章节，以书本内容为依据做 AI 学习"""
    __tablename__ = "books"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    owner_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    title: Mapped[str] = mapped_column(String(200), default="未命名书本")
    author: Mapped[str | None] = mapped_column(String(100), nullable=True)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.now)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.now, onupdate=datetime.now)

    chapters: Mapped[list["BookChapter"]] = relationship(
        back_populates="book", cascade="all, delete-orphan", order_by="BookChapter.seq"
    )
    practices: Mapped[list["BookPractice"]] = relationship(
        back_populates="book", cascade="all, delete-orphan"
    )

    def to_dict(self) -> dict:
        total = len(self.chapters)
        done = sum(1 for c in self.chapters if c.status == "completed")
        return {
            "id": self.id,
            "title": self.title,
            "author": self.author,
            "description": self.description,
            "total_chapters": total,
            "completed_chapters": done,
            "progress": int(done / total * 100) if total else 0,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }


class BookChapter(Base):
    """书本章节/节：含原文、AI 分析结果、完成状态"""
    __tablename__ = "book_chapters"
    __table_args__ = (
        Index("ix_book_chapters_book_seq", "book_id", "seq"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    owner_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    book_id: Mapped[int] = mapped_column(Integer, ForeignKey("books.id", ondelete="CASCADE"))
    seq: Mapped[int] = mapped_column(Integer, default=0)
    title: Mapped[str] = mapped_column(String(200), default="未命名章节")
    content: Mapped[str] = mapped_column(Text, default="")
    status: Mapped[str] = mapped_column(String(20), default="pending")  # pending/analyzing/completed
    analysis_json: Mapped[str | None] = mapped_column(Text, nullable=True)  # AI 语法/长难句分析
    practice_count: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.now)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.now, onupdate=datetime.now)

    book: Mapped[Book] = relationship(back_populates="chapters")
    practices: Mapped[list["BookPractice"]] = relationship(
        back_populates="chapter", cascade="all, delete-orphan"
    )

    def to_dict(self, include_content: bool = True) -> dict:
        data = {
            "id": self.id,
            "book_id": self.book_id,
            "seq": self.seq,
            "title": self.title,
            "status": self.status,
            "practice_count": self.practice_count,
            "has_analysis": bool(self.analysis_json),
        }
        if include_content:
            data["content"] = self.content
            data["analysis"] = json.loads(self.analysis_json) if self.analysis_json else None
        return data


class BookPractice(Base):
    """书本习题：基于章节内容由 AI 生成，可作答"""
    __tablename__ = "book_practices"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    owner_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    book_id: Mapped[int] = mapped_column(Integer, ForeignKey("books.id", ondelete="CASCADE"))
    chapter_id: Mapped[int] = mapped_column(Integer, ForeignKey("book_chapters.id", ondelete="CASCADE"))
    type: Mapped[str] = mapped_column(String(20), default="choice")  # choice / blank
    question: Mapped[str] = mapped_column(Text, default="")
    options_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    answer: Mapped[str] = mapped_column(Text, default="")
    explanation: Mapped[str | None] = mapped_column(Text, nullable=True)
    user_answer: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_correct: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.now)

    book: Mapped[Book] = relationship(back_populates="practices")
    chapter: Mapped[BookChapter] = relationship(back_populates="practices")

    def to_dict(self) -> dict:
        import json
        return {
            "id": self.id,
            "book_id": self.book_id,
            "chapter_id": self.chapter_id,
            "type": self.type,
            "question": self.question,
            "options": json.loads(self.options_json) if self.options_json else [],
            "answer": self.answer,
            "explanation": self.explanation,
            "user_answer": self.user_answer,
            "is_correct": self.is_correct,
        }


class Setting(Base):
    """用户配置（owner_id + key 复合主键）"""
    __tablename__ = "settings"

    owner_id: Mapped[int] = mapped_column(Integer, primary_key=True, default=0)  # 0 = 全局默认
    key: Mapped[str] = mapped_column(String(100), primary_key=True)
    value_json: Mapped[str] = mapped_column(Text, default="{}")
