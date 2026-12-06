"""设置 API：主题、字体、字幕模式、模型档位、LLM 配置状态（按用户隔离）"""
from __future__ import annotations

import json
from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from app.database import get_db
from app.models import Setting, User
from app.schemas import APIResponse, SettingsUpdateRequest
from app.config import settings
from app.auth import get_current_user, current_llm
from app.services.asr_service import ASR_PRESETS

router = APIRouter(prefix="/api/settings", tags=["设置"])


@router.get("", response_model=APIResponse)
async def get_settings(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    # 先读全局默认（owner_id=0），再用用户自己的覆盖
    rows = (await db.execute(
        select(Setting).where(Setting.owner_id.in_([0, user.id]))
    )).scalars().all()
    values = {}
    for row in rows:
        try:
            values[row.key] = json.loads(row.value_json)
        except Exception:
            values[row.key] = row.value_json

    llm = current_llm()
    values["system_info"] = {
        "llm_available": llm.available,
        "llm_model": (llm.model or settings.llm_model) if llm.available else None,
        "llm_source": "user" if llm.from_user else ("global" if llm.available else "none"),
        "whisper_model": settings.whisper_model,
        "platform": "windows",
        "asr_presets": ASR_PRESETS,
    }
    return APIResponse(data=values)


@router.put("", response_model=APIResponse)
async def update_settings(
    req: SettingsUpdateRequest,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    setting = await db.get(Setting, (user.id, req.key))
    value_json = json.dumps(req.value, ensure_ascii=False)
    if setting:
        setting.value_json = value_json
    else:
        db.add(Setting(owner_id=user.id, key=req.key, value_json=value_json))
    await db.commit()
    return APIResponse(data={req.key: req.value}, message="设置已保存")
