"""Pydantic 请求/响应模型（API 数据契约）"""
from __future__ import annotations

from typing import Any
from pydantic import BaseModel, Field


class APIResponse(BaseModel):
    code: int = 0
    data: Any = None
    message: str = "ok"


class RegisterRequest(BaseModel):
    username: str
    password: str
    display_name: str | None = None


class LoginRequest(BaseModel):
    username: str
    password: str


class LLMConfigUpdateRequest(BaseModel):
    llm_base_url: str | None = None
    llm_api_key: str | None = None
    llm_model: str | None = None


class RecordingStartRequest(BaseModel):
    title: str = "未命名听力"
    source: str = Field(default="system", pattern="^(mic|system|both)$")


class RecordingStatusResponse(BaseModel):
    state: str
    duration_ms: int
    level: float
    source: str | None
    recording_id: int | None
    title: str | None = None


class SegmentUpdateRequest(BaseModel):
    text_en: str | None = None
    text_zh: str | None = None
    is_favorite: bool | None = None


class RecordingRenameRequest(BaseModel):
    title: str


class SettingsUpdateRequest(BaseModel):
    key: str
    value: Any


class WordUpdateRequest(BaseModel):
    mastered: bool | None = None
    meaning: str | None = None


class PracticeAnswerRequest(BaseModel):
    practice_id: int
    answer: str


class BookChapterInput(BaseModel):
    title: str
    content: str = ""


class BookCreateRequest(BaseModel):
    title: str
    author: str | None = None
    description: str | None = None
    chapters: list[BookChapterInput] = []


class BookChapterUpdateRequest(BaseModel):
    title: str | None = None
    content: str | None = None
    status: str | None = None


class BookPracticeAnswerRequest(BaseModel):
    answer: str
