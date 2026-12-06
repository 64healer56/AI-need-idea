"""清理导入功能测试遗留的数据与音频文件（保留 jfk.flac 测试素材）"""
import asyncio
from pathlib import Path

from app.database import AsyncSessionLocal
from app.models import Recording, Segment, Word, Practice
from app.config import AUDIO_DIR
from sqlalchemy import delete, select


async def clean():
    async with AsyncSessionLocal() as s:
        ids = (await s.execute(select(Recording.id))).scalars().all()
        for rid in ids:
            await s.execute(delete(Word).where(Word.recording_id == rid))
            await s.execute(delete(Practice).where(Practice.recording_id == rid))
            await s.execute(delete(Segment).where(Segment.recording_id == rid))
        await s.execute(delete(Recording))
        await s.commit()
    print(f"数据库测试记录已清理（{len(ids)} 条）")

    removed = 0
    for f in AUDIO_DIR.iterdir():
        if f.name == "jfk.flac":
            continue
        if f.name.startswith(("imported_", "recording_")):
            f.unlink(missing_ok=True)
            removed += 1
    print(f"测试音频已清理（{removed} 个），保留 jfk.flac")


asyncio.run(clean())
