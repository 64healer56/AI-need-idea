"""
ListenAI 后端主程序
FastAPI 应用入口：路由注册、CORS、WebSocket 实时字幕、静态前端托管。
"""
from __future__ import annotations

import json
from contextlib import asynccontextmanager

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from pathlib import Path

from app.config import settings
from app.database import init_db, AsyncSessionLocal
from app.api import recording, recordings, learning, settings as settings_api, import_audio, books, auth_api, feedback
from app.api.recording import register_realtime_callback, recover_stale_recordings
from app.auth import decode_token, set_user_llm, reset_user_llm
from app.models import User
from sqlalchemy import select


@asynccontextmanager
async def lifespan(app: FastAPI):
    """应用启动时初始化数据库"""
    await init_db()
    await recover_stale_recordings()
    print(f"[ListenAI] 数据库已初始化: {settings.database_url}")
    print(f"[ListenAI] 服务地址: http://{settings.host}:{settings.port}")
    yield


app = FastAPI(
    title="ListenAI API",
    description="智能英语听力助手后端服务",
    version="1.0.0",
    lifespan=lifespan,
)

# CORS：允许本地前端 + 局域网手机访问
# 手机通过 http://<电脑局域网IP>:8000 访问，来源随 IP 变化，故放开来源限制。
# 后端监听 0.0.0.0 仅用于本地可信 WiFi；请勿直接暴露到公网。
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def user_llm_context(request, call_next):
    """每个请求按登录用户设置 LLM 配置上下文（Key 只属于调用者）"""
    raw = None
    auth = request.headers.get("authorization", "")
    if auth.lower().startswith("bearer "):
        raw = auth[7:].strip()
    elif request.query_params.get("token"):
        raw = request.query_params["token"].strip()
    token = None
    uid = decode_token(raw) if raw else None
    if uid:
        try:
            async with AsyncSessionLocal() as db:
                user = await db.get(User, uid)
                if user and user.is_active:
                    token = set_user_llm(user)
        except Exception:
            pass
    try:
        return await call_next(request)
    finally:
        if token is not None:
            reset_user_llm(token)


# 注册路由
app.include_router(auth_api.router)
app.include_router(recording.router)
app.include_router(recordings.router)
app.include_router(learning.router)
app.include_router(settings_api.router)
app.include_router(import_audio.router)
app.include_router(books.router)
app.include_router(feedback.router)


# ---------- WebSocket 实时字幕推送 ----------
class ConnectionManager:
    def __init__(self):
        self.active: list[WebSocket] = []

    async def connect(self, ws: WebSocket):
        await ws.accept()
        self.active.append(ws)

    def disconnect(self, ws: WebSocket):
        if ws in self.active:
            self.active.remove(ws)

    async def broadcast(self, data: dict):
        dead = []
        for ws in self.active:
            try:
                await ws.send_json(data)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.disconnect(ws)


manager = ConnectionManager()


# 注册转写回调：ASR 结果 → WebSocket 推送
def _ws_realtime_callback(segments: list[dict]):
    import asyncio
    # 处理完成通知可能带 type 字段
    if segments and segments[0].get("type") == "processing_done":
        payload = {"type": "processing_done", "recording_id": segments[0]["recording_id"]}
    else:
        payload = {"type": "segments", "segments": segments}
    # 在事件循环中广播
    try:
        loop = asyncio.get_event_loop()
        if loop.is_running():
            asyncio.run_coroutine_threadsafe(manager.broadcast(payload), loop)
    except Exception:
        pass


register_realtime_callback(_ws_realtime_callback)


@app.websocket("/ws/transcript")
async def websocket_transcript(ws: WebSocket):
    """实时字幕 WebSocket 端点（需携带有效 token）"""
    token = ws.query_params.get("token", "")
    if not decode_token(token):
        await ws.close(code=4401)
        return
    await manager.connect(ws)
    try:
        while True:
            # 接收客户端消息（保持连接活跃）
            await ws.receive_text()
    except WebSocketDisconnect:
        manager.disconnect(ws)


@app.get("/api/health")
async def health():
    return {"status": "ok", "service": "ListenAI"}


# ---------- 静态文件托管（生产模式）----------
_PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent
FRONTEND_DIST = _PROJECT_ROOT / "frontend" / "webroot"
if not FRONTEND_DIST.exists():
    FRONTEND_DIST = _PROJECT_ROOT / "frontend" / "dist"
# 云端发布包：前端产物放在 backend/frontend_dist
CLOUD_DIST = Path(__file__).resolve().parent.parent / "frontend_dist"
if CLOUD_DIST.exists():
    FRONTEND_DIST = CLOUD_DIST
if FRONTEND_DIST.exists():
    app.mount("/assets", StaticFiles(directory=FRONTEND_DIST / "assets"), name="assets")

    # PWA 资源必须在 SPA 回退之前显式返回，否则会被 index.html 拦截
    @app.get("/manifest.webmanifest", include_in_schema=False)
    async def serve_manifest():
        return FileResponse(
            FRONTEND_DIST / "manifest.webmanifest",
            media_type="application/manifest+json",
        )

    @app.get("/icon.svg", include_in_schema=False)
    async def serve_icon():
        return FileResponse(FRONTEND_DIST / "icon.svg", media_type="image/svg+xml")

    @app.get("/{full_path:path}")
    async def serve_frontend(full_path: str):
        """SPA 路由回退到 index.html"""
        index = FRONTEND_DIST / "index.html"
        if index.exists():
            return FileResponse(index)
        return {"error": "前端未构建"}
