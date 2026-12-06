"""用户鉴权：密码哈希 + 签名 token + 当前用户依赖 + 按用户 LLM 配置上下文。

用标准库实现，不引入额外依赖：
- 密码：PBKDF2-HMAC-SHA256 加盐
- Token：base64url(payload).signature，HMAC-SHA256 签名，7 天有效
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import secrets
import time
from contextvars import ContextVar
from pathlib import Path

from fastapi import Depends, Header, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from app.config import DATA_DIR, settings as app_settings
from app.database import get_db
from app.models import User

TOKEN_TTL = 7 * 24 * 3600  # 7 天

# 签名密钥：优先环境变量，否则持久化到本地文件（重启后 token 仍有效）
_secret_file = Path(DATA_DIR) / "auth_secret.key"


def _load_secret() -> bytes:
    env = os.getenv("LISTENAI_AUTH_SECRET", "").strip()
    if env:
        return env.encode()
    try:
        if _secret_file.exists():
            return _secret_file.read_bytes().strip()
        _secret_file.parent.mkdir(parents=True, exist_ok=True)
        secret = secrets.token_hex(32).encode()
        _secret_file.write_bytes(secret)
        return secret
    except Exception:
        return secrets.token_hex(32).encode()


SECRET = _load_secret()


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, 120_000)
    return f"pbkdf2_sha256$120000${base64.b64encode(salt).decode()}${base64.b64encode(dk).decode()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        alg, rounds, salt_b64, dk_b64 = stored.split("$")
        if alg != "pbkdf2_sha256":
            return False
        salt = base64.b64decode(salt_b64)
        expected = base64.b64decode(dk_b64)
        actual = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, int(rounds))
        return hmac.compare_digest(actual, expected)
    except Exception:
        return False


def _b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def _b64url_decode(s: str) -> bytes:
    return base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))


def create_token(user_id: int) -> str:
    payload = {"uid": user_id, "exp": int(time.time()) + TOKEN_TTL, "nonce": secrets.token_hex(6)}
    body = _b64url(json.dumps(payload, separators=(",", ":")).encode())
    sig = _b64url(hmac.new(SECRET, body.encode(), hashlib.sha256).digest())
    return f"{body}.{sig}"


def decode_token(token: str) -> int | None:
    try:
        body, sig = token.split(".", 1)
        expected = _b64url(hmac.new(SECRET, body.encode(), hashlib.sha256).digest())
        if not hmac.compare_digest(sig, expected):
            return None
        payload = json.loads(_b64url_decode(body))
        if int(payload.get("exp", 0)) < int(time.time()):
            return None
        return int(payload["uid"])
    except Exception:
        return None


async def get_current_user(
    authorization: str | None = Header(None),
    token: str | None = None,  # query 备用：<audio src> 无法设置 Header
    db: AsyncSession = Depends(get_db),
) -> User:
    """FastAPI 依赖：从 Bearer token 解析当前用户（Header 或 query 均可）"""
    raw = None
    if authorization and authorization.lower().startswith("bearer "):
        raw = authorization[7:].strip()
    elif token:
        raw = token.strip()
    if not raw:
        raise HTTPException(status_code=401, detail="请先登录")
    uid = decode_token(raw)
    if uid is None:
        raise HTTPException(status_code=401, detail="登录已过期，请重新登录")
    result = await db.execute(select(User).where(User.id == uid, User.is_active.is_(True)))
    user = result.scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=401, detail="账号不存在或已禁用")
    return user


# ---------- 按用户 LLM 配置（contextvar，请求内生效）----------
class UserLLM:
    """单个用户的 LLM 连接参数；global=False 时覆盖后端 .env 配置"""

    def __init__(self, user: User | None):
        self.api_key = (user.llm_api_key or "").strip() if user else ""
        self.base_url = (user.llm_base_url or "").strip() if user else ""
        self.model = (user.llm_model or "").strip() if user else ""
        self.from_user = bool(self.api_key)

    @property
    def available(self) -> bool:
        return self.from_user or bool(app_settings.llm_api_key.strip())


_current_llm: ContextVar[UserLLM | None] = ContextVar("current_llm", default=None)


def set_user_llm(user: User | None):
    return _current_llm.set(UserLLM(user))


def reset_user_llm(token):
    _current_llm.reset(token)


def current_llm() -> UserLLM:
    return _current_llm.get() or UserLLM(None)


def owned(model, user: User, condition=None):
    """构造按用户过滤的 SQLAlchemy 条件（owner_id 为 NULL 的历史数据只归首个用户接管）"""
    from sqlalchemy import or_
    cond = model.owner_id == user.id
    if condition is not None:
        cond = cond & condition
    return cond
