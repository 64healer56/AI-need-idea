"""数据库连接与会话管理（SQLAlchemy 2.0 async）"""
from __future__ import annotations

from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession
from sqlalchemy import select, text
from app.config import settings
from app.models import Base, Setting

engine = create_async_engine(
    settings.database_url,
    echo=False,
    future=True,
)

AsyncSessionLocal = async_sessionmaker(
    engine, class_=AsyncSession, expire_on_commit=False
)


async def init_db() -> None:
    """建表（含旧库轻量迁移）并写入默认配置"""
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

        # 旧库补列：owner_id（用户隔离）及早期 progress/error_message
        for table in ("recordings", "segments", "words", "practices",
                      "books", "book_chapters", "book_practices"):
            cols = (await conn.execute(text(f"PRAGMA table_info({table})"))).fetchall()
            existing = {row[1] for row in cols}
            if "owner_id" not in existing:
                await conn.execute(text(
                    f"ALTER TABLE {table} ADD COLUMN owner_id INTEGER"
                ))
                await conn.execute(text(
                    f"CREATE INDEX IF NOT EXISTS ix_{table}_owner ON {table}(owner_id)"
                ))
        cols = (await conn.execute(text("PRAGMA table_info(recordings)"))).fetchall()
        existing = {row[1] for row in cols}
        if "progress" not in existing:
            await conn.execute(text("ALTER TABLE recordings ADD COLUMN progress INTEGER DEFAULT 0"))
        if "error_message" not in existing:
            await conn.execute(text("ALTER TABLE recordings ADD COLUMN error_message TEXT"))

        # settings 表主键从 key 改为 (owner_id, key)：旧表需重建并保留数据
        cols = (await conn.execute(text("PRAGMA table_info(settings)"))).fetchall()
        if cols and not any(row[1] == "owner_id" for row in cols):
            await conn.execute(text("ALTER TABLE settings RENAME TO settings_old"))
            await conn.execute(text(
                "CREATE TABLE settings (owner_id INTEGER NOT NULL DEFAULT 0, "
                "key VARCHAR(100) NOT NULL, value_json TEXT DEFAULT '{}', "
                "PRIMARY KEY (owner_id, key))"
            ))
            await conn.execute(text(
                "INSERT OR REPLACE INTO settings (owner_id, key, value_json) "
                "SELECT 0, key, value_json FROM settings_old"
            ))
            await conn.execute(text("DROP TABLE settings_old"))

    defaults = {
        "theme": '"light"',
        "font_size": '16',
        "subtitle_mode": '"bilingual"',  # bilingual / en_only
        "auto_scroll": 'true',
        "whisper_model": f'"{settings.whisper_model}"',
        "default_source": f'"{settings.default_audio_source}"',
    }
    async with AsyncSessionLocal() as session:
        for key, value in defaults.items():
            setting = await session.get(Setting, (0, key))
            if setting is None:
                session.add(Setting(owner_id=0, key=key, value_json=value))
        await session.commit()


async def get_db() -> AsyncSession:
    """FastAPI 依赖注入：每个请求一个会话"""
    async with AsyncSessionLocal() as session:
        try:
            yield session
            await session.commit()
        except Exception:
            await session.rollback()
            raise
