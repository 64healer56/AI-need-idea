"""
翻译服务（第五阶段）
逐句英译中，保留原文，上下文感知（多义词/俚语），单词释义。
LLM 不可用时提供明确的降级说明（不伪造翻译结果）。
"""
from __future__ import annotations

import re
from dataclasses import dataclass

from app.services.llm_client import llm_client, LLMError, parse_json_response
from app.services.dictionary_service import dictionary_service


@dataclass
class TranslationResult:
    text_zh: str
    notes: str | None = None  # 俚语/习语解释


class TranslationService:
    """逐句翻译，保留原文不删减"""

    def translate_segments(
        self,
        segments: list[dict],
    ) -> list[TranslationResult]:
        """
        批量逐句翻译。
        segments: [{"text_en": "...", "start_ms": 0, ...}, ...]
        使用前后各 2 句作为上下文，保证多义词翻译准确。
        """
        if not segments:
            return []

        if not llm_client.available:
            raise LLMError(
                "翻译需要配置 LLM API（LLM_API_KEY）。ASR 转写可离线使用，"
                "但翻译与 AI 学习功能需要 LLM。请在 .env 中配置或改用 Ollama 本地模型。"
            )

        results: list[TranslationResult] = []
        # 分批翻译，每批 15 句，避免单次请求过长
        batch_size = 15
        for i in range(0, len(segments), batch_size):
            batch = segments[i:i + batch_size]
            batch_results = self._translate_batch(batch, segments, i)
            results.extend(batch_results)
        return results

    def _translate_batch(
        self,
        batch: list[dict],
        all_segments: list[dict],
        offset: int,
    ) -> list[TranslationResult]:
        # 构造带上下文的输入
        lines = []
        for j, seg in enumerate(batch):
            idx = offset + j
            context_before = " ".join(
                s.get("text_en", "") for s in all_segments[max(0, idx - 2):idx]
            )
            context_after = " ".join(
                s.get("text_en", "") for s in all_segments[idx + 1:idx + 3]
            )
            lines.append(
                f"[{j}] 前文: {context_before}\n"
                f"   本句: {seg.get('text_en', '')}\n"
                f"   后文: {context_after}"
            )

        prompt = f"""你是一位专业的英汉翻译与英语教师。请逐句翻译以下英语听力内容为中文。

要求：
1. 保留原文完整含义，不要删减、改写或总结。
2. 结合上下文判断多义词的含义。
3. 遇到俚语、习语、口语表达，在 notes 字段给出简短解释。
4. 翻译自然流畅，符合中文表达习惯。
5. 只返回 JSON 数组，格式为：
   [{{"i": 0, "translation": "中文翻译", "notes": "俚语解释或null"}}, ...]

待翻译内容：
{chr(10).join(lines)}
"""
        messages = [
            {"role": "system", "content": "你是专业英汉翻译，严格按 JSON 格式输出，不要多余文字。"},
            {"role": "user", "content": prompt},
        ]

        data = llm_client.chat_json(messages, temperature=0.2)
        if not isinstance(data, list):
            raise LLMError("翻译响应格式异常：期望 JSON 数组")

        # 按索引对齐
        by_index = {}
        for item in data:
            if isinstance(item, dict) and "i" in item:
                by_index[int(item["i"])] = item

        results = []
        for j, seg in enumerate(batch):
            item = by_index.get(j, {})
            translation = item.get("translation") or ""
            notes = item.get("notes")
            if notes in ("null", "None", ""):
                notes = None
            results.append(TranslationResult(text_zh=translation, notes=notes))
        return results

    def translate_single(self, text_en: str) -> TranslationResult:
        """翻译单句"""
        messages = [
            {"role": "system", "content": "你是专业英汉翻译，只返回 JSON：{\"translation\": \"...\", \"notes\": null}"},
            {"role": "user", "content": f"翻译这句英语为中文（保留完整含义，解释其中俚语）：{text_en}"},
        ]
        data = llm_client.chat_json(messages, temperature=0.2)
        return TranslationResult(
            text_zh=data.get("translation", ""),
            notes=data.get("notes"),
        )

    def explain_term(self, term: str, context: str = "", force_ai: bool = False) -> dict:
        """查询单词 / 短语 / 固定搭配 / 习语，返回结构化解释。

        默认先查内置离线词典（不消耗 API）；未收录或 force_ai=True 时才走 LLM。
        字段与旧版 word 查询兼容，并额外返回 source 标明来源。
        """
        is_phrase = bool(re.search(r"[\s-]", term.strip()))
        kind_hint = "短语或固定搭配" if is_phrase else "单词"

        if not force_ai:
            local = dictionary_service.lookup(term)
            if local:
                return local

        if not llm_client.available:
            return {
                "term": term,
                "word": term,
                "type": "phrase" if is_phrase else "word",
                "phonetic": "—",
                "pos": "—",
                "meaning": "离线词典未收录该词条。配置 LLM 后可查询短语、固定搭配、习语及结合上下文的解释。",
                "literal": "",
                "usage": "",
                "structure": "",
                "example": "",
                "collocations": [],
                "source": "dictionary_miss",
            }
        messages = [
            {
                "role": "system",
                "content": (
                    "你是英语词典与搭配专家。查询项可能是单词、短语、固定搭配或习语。"
                    "请判断其类型并给出准确解释，**必须结合所给上下文**判断含义。"
                    "只返回 JSON，不要多余文字，格式：\n"
                    '{"term":"原查询项","type":"word|phrase|collocation|idiom",'
                    '"phonetic":"音标（短语可给整体或重点词音标）","pos":"词性/短语类型",'
                    '"meaning":"中文含义（结合上下文）","literal":"字面义（仅短语/习语填，单词可空字符串）",'
                    '"usage":"用法说明/使用场景（中文）","structure":"结构分析（如动词+介词，仅短语填，否则空字符串）",'
                    '"example":"最贴合上下文的英文例句","collocations":["相关搭配1","相关搭配2"]}'
                ),
            },
            {
                "role": "user",
                "content": (
                    f"查询{kind_hint} '{term}'"
                    + (f"\n上下文原句：{context}" if context else "")
                    + "\n请严格只返回上述 JSON。"
                ),
            },
        ]
        data = llm_client.chat_json(messages, temperature=0.1)
        if not isinstance(data, dict):
            raise LLMError("查询响应格式异常：期望 JSON 对象")

        # 规整字段，保证前端拿到稳定结构；缺字段给默认值而非报错。
        result = {
            "term": term,
            "word": data.get("term") or term,  # 兼容旧字段
            "type": data.get("type") or ("phrase" if is_phrase else "word"),
            "phonetic": data.get("phonetic") or "—",
            "pos": data.get("pos") or "—",
            "meaning": data.get("meaning") or "",
            "literal": data.get("literal") or "",
            "usage": data.get("usage") or "",
            "structure": data.get("structure") or "",
            "example": data.get("example") or "",
            "collocations": data.get("collocations") or [],
            "source": "ai",
        }
        if not isinstance(result["collocations"], list):
            result["collocations"] = []
        return result

    def explain_word(self, word: str, context: str = "") -> dict:
        """兼容旧接口：查询单词（内部走 explain_term）"""
        return self.explain_term(word, context)


# 全局单例
translation_service = TranslationService()
