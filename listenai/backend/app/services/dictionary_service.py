"""离线词典服务：优先查本地 ECDICT 精简词库，不消耗任何 API。

数据来源：ECDICT（MIT）派生的精简词表，约 2.36 万常用词族 + 19.7 万词形映射。
"""
from __future__ import annotations

import re
import sqlite3
from pathlib import Path

from app.config import BASE_DIR

DICT_PATH = Path(BASE_DIR) / "dictionary" / "ecdict.db"


class DictionaryService:
    """轻量本地词典；数据库不存在时自动降级为不可用。"""

    def available(self) -> bool:
        return DICT_PATH.exists()

    @staticmethod
    def _clean(term: str) -> str:
        value = term.strip().lower()
        return re.sub(r"^[^a-z0-9'-]+|[^a-z0-9'-]+$", "", value)

    def lookup(self, term: str) -> dict | None:
        if not self.available():
            return None
        clean = self._clean(term)
        if len(clean) < 2:
            return None
        try:
            conn = sqlite3.connect(f"file:{DICT_PATH}?mode=ro", uri=True)
            conn.row_factory = sqlite3.Row
            try:
                row = conn.execute("SELECT * FROM entries WHERE lemma=?", (clean,)).fetchone()
                head = None
                if row is None:
                    mapped = conn.execute(
                        "SELECT head FROM lemma_map WHERE surface=?", (clean,)
                    ).fetchone()
                    if mapped:
                        head = mapped["head"]
                        row = conn.execute(
                            "SELECT * FROM entries WHERE lemma=?", (head,)
                        ).fetchone()
                if row is None:
                    # 连字符/空格形态近似匹配：look-after -> look after
                    alt = clean.replace("-", " ")
                    row = conn.execute("SELECT * FROM entries WHERE lemma=?", (alt,)).fetchone()
                if row is None:
                    return None
                data = dict(row)
            finally:
                conn.close()
        except Exception:
            return None

        is_phrase = bool(re.search(r"[\s-]", clean))
        tags = (data.get("tag") or "").strip()
        usage_bits = ["离线词典释义（ECDICT）"]
        if tags:
            usage_bits.append(f"词汇标签：{tags}")
        if data.get("freq_band"):
            usage_bits.append(f"词频带：{data['freq_band']}")
        if data.get("collins"):
            usage_bits.append(f"柯林斯星级：{data['collins']}/5")
        if data.get("oxford"):
            usage_bits.append("牛津 3000 核心词")
        if head and head != clean:
            usage_bits.append(f"词形还原：{clean} → {head}")

        phonetic = (data.get("phonetic") or "").strip().strip("'")
        pos = (data.get("pos") or "").strip()
        return {
            "term": term,
            "word": data.get("lemma") or clean,
            "type": "phrase" if is_phrase else "word",
            "phonetic": phonetic or "—",
            "pos": pos or "—",
            "meaning": (data.get("translation") or "").strip(),
            "literal": "",
            "usage": " · ".join(usage_bits),
            "structure": "",
            "example": "",
            "collocations": [],
            "source": "dictionary",
            "source_name": "ECDICT 离线词典",
            "tags": tags,
            "rank": data.get("rank"),
        }


# 全局单例
dictionary_service = DictionaryService()
