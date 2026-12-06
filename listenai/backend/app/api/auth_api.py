"""用户账号 API：注册 / 登录 / 当前用户 / 个人 LLM 配置"""
from __future__ import annotations

from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func, update

from fastapi import APIRouter, Depends, HTTPException

from app.database import get_db
from app.models import User, Recording, Book, Word, Practice, BookChapter, BookPractice
from app.schemas import APIResponse, RegisterRequest, LoginRequest, LLMConfigUpdateRequest
from app.auth import hash_password, verify_password, create_token, get_current_user

router = APIRouter(prefix="/api/auth", tags=["用户账号"])


@router.post("/register", response_model=APIResponse)
async def register(req: RegisterRequest, db: AsyncSession = Depends(get_db)):
    username = req.username.strip().lower()
    if not username or len(username) < 2 or len(username) > 50:
        return APIResponse(code=400, message="用户名需 2-50 个字符")
    if not req.password or len(req.password) < 6:
        return APIResponse(code=400, message="密码至少 6 位")
    dup = await db.execute(select(User).where(User.username == username))
    if dup.scalar_one_or_none():
        return APIResponse(code=400, message="用户名已被占用")

    count = (await db.execute(select(func.count()).select_from(User))).scalar() or 0
    user = User(
        username=username,
        password_hash=hash_password(req.password),
        display_name=(req.display_name or username).strip()[:50],
    )
    db.add(user)
    await db.flush()

    # 第一个注册的用户接收本机已有的历史数据（升级前的录音/书本），
    # 之后注册的用户从空白空间开始。
    if count == 0:
        for model in (Recording, Book, Word, Practice, BookChapter, BookPractice):
            await db.execute(update(model).where(model.owner_id.is_(None)).values(owner_id=user.id))

    await db.commit()
    return APIResponse(
        data={"token": create_token(user.id), "user": user.to_dict()},
        message="注册成功",
    )


@router.post("/login", response_model=APIResponse)
async def login(req: LoginRequest, db: AsyncSession = Depends(get_db)):
    username = req.username.strip().lower()
    result = await db.execute(select(User).where(User.username == username))
    user = result.scalar_one_or_none()
    if not user or not verify_password(req.password, user.password_hash):
        return APIResponse(code=400, message="用户名或密码错误")
    if not user.is_active:
        return APIResponse(code=400, message="账号已禁用")
    return APIResponse(
        data={"token": create_token(user.id), "user": user.to_dict()},
        message="登录成功",
    )


@router.get("/me", response_model=APIResponse)
async def me(user: User = Depends(get_current_user)):
    return APIResponse(data=user.to_dict())


@router.patch("/llm", response_model=APIResponse)
async def update_llm_config(
    req: LLMConfigUpdateRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """保存当前用户自己的 LLM 配置；留空表示使用后端全局配置。"""
    if req.llm_api_key is not None:
        key = req.llm_api_key.strip()
        # '****' 占位表示不修改（前端不回传明文 Key 时使用）
        user.llm_api_key = None if key in ("", "****") else key
    if req.llm_base_url is not None:
        user.llm_base_url = req.llm_base_url.strip() or None
    if req.llm_model is not None:
        user.llm_model = req.llm_model.strip() or None
    await db.commit()
    return APIResponse(data=user.to_dict(), message="AI 服务配置已保存")
