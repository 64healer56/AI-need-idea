"""
AI 英语学习服务（第六阶段）
基于已转写的真实内容生成：生词提取、重点句子语法分析、听力总结、练习题。
所有内容基于真实转写文本，非硬编码。
"""
from __future__ import annotations

import re
from collections import Counter

from app.services.llm_client import llm_client, LLMError, parse_json_response

# 常见英语功能词（生词提取时排除）
STOP_WORDS = {
    "i", "me", "my", "we", "us", "our", "you", "your", "he", "him", "his",
    "she", "her", "it", "its", "they", "them", "their", "a", "an", "the",
    "is", "am", "are", "was", "were", "be", "been", "being", "have", "has",
    "had", "do", "does", "did", "will", "would", "could", "should", "can",
    "may", "might", "must", "to", "of", "in", "on", "at", "by", "for",
    "with", "as", "from", "and", "but", "or", "so", "if", "than", "that",
    "this", "these", "those", "there", "here", "what", "which", "who",
    "when", "where", "why", "how", "not", "no", "yes", "very", "just",
    "also", "too", "now", "then", "about", "into", "over", "after", "before",
}


class LearningService:
    """基于真实转写内容生成学习资料"""

    def extract_vocabulary(
        self,
        segments: list[dict],
        top_n: int = 20,
    ) -> list[dict]:
        """生词提取：统计词频（排除功能词），返回高频实词"""
        word_counter: Counter = Counter()
        word_context: dict[str, str] = {}

        for seg in segments:
            text = seg.get("text_en", "")
            words = re.findall(r"[a-zA-Z][a-zA-Z'-]*", text.lower())
            for w in words:
                if len(w) < 3 or w in STOP_WORDS:
                    continue
                word_counter[w] += 1
                if w not in word_context:
                    word_context[w] = text

        top_words = word_counter.most_common(top_n)
        # 用 LLM 补充音标、词性、释义
        if llm_client.available and top_words:
            try:
                return self._enrich_words_llm(top_words, word_context)
            except LLMError:
                pass  # LLM 失败时退回基础词频列表

        return [
            {
                "word": w,
                "frequency": freq,
                "context": word_context.get(w),
                "phonetic": None, "pos": None, "meaning": None,
                "enriched": False,
            }
            for w, freq in top_words
        ]

    def _enrich_words_llm(
        self,
        top_words: list[tuple[str, int]],
        word_context: dict[str, str],
    ) -> list[dict]:
        words_list = [w for w, _ in top_words]
        prompt = f"""请为以下英语单词提供音标、词性和中文释义。
单词列表: {json_dumps(words_list)}
只返回 JSON 数组: [{{"word":"...","phonetic":"/.../","pos":"n./v./adj.","meaning":"中文释义"}}, ...]
注意结合听力语境，给出最常见的含义。"""
        messages = [
            {"role": "system", "content": "你是英语词典专家，只返回 JSON 数组。"},
            {"role": "user", "content": prompt},
        ]
        data = llm_client.chat_json(messages, temperature=0.1)
        enriched = {}
        if isinstance(data, list):
            for item in data:
                if isinstance(item, dict) and "word" in item:
                    enriched[item["word"].lower()] = item

        result = []
        freq_map = dict(top_words)
        for w in words_list:
            info = enriched.get(w, {})
            result.append({
                "word": w,
                "frequency": freq_map[w],
                "context": word_context.get(w),
                "phonetic": info.get("phonetic"),
                "pos": info.get("pos"),
                "meaning": info.get("meaning"),
                "enriched": bool(info),
            })
        return result

    def analyze_sentences(self, segments: list[dict]) -> dict:
        """重点句子分析：语法结构、长难句、口语表达"""
        if not llm_client.available:
            raise LLMError("句子分析需要配置 LLM API。")

        text = "\n".join(
            f"[{s['seq']}] {s.get('text_en', '')}" for s in segments[:30]
        )
        prompt = f"""以下是英语听力转写内容。请分析其中的重点句子。
要求：
1. 挑出 3-5 个最值得学习的句子（长难句或含重要语法/口语表达）。
2. 分析每个句子的语法结构。
3. 解释含义，给出自然的中文翻译。
4. 指出其中的口语表达或固定搭配。
只返回 JSON 格式：
{{"analyses": [{{"seq": 0, "sentence": "...", "structure": "语法结构分析", "explanation": "中文解释", "expressions": ["表达1", "表达2"]}}]}}

内容：
{text}
"""
        messages = [
            {"role": "system", "content": "你是英语语法教师，只返回 JSON。"},
            {"role": "user", "content": prompt},
        ]
        return llm_client.chat_json(messages, temperature=0.3)

    def generate_summary(self, segments: list[dict]) -> str:
        """听力内容总结"""
        if not llm_client.available:
            raise LLMError("AI 总结需要配置 LLM API。")

        text = "\n".join(s.get("text_en", "") for s in segments[:50])
        messages = [
            {"role": "system", "content": "你是英语学习助手。用简洁中文总结听力内容，包括主题、要点和关键表达。"},
            {"role": "user", "content": f"总结以下英语听力内容：\n{text}"},
        ]
        return llm_client.chat(messages, temperature=0.3)

    def generate_practices(self, segments: list[dict]) -> list[dict]:
        """生成听力练习题：选择题 + 填空题"""
        if not llm_client.available:
            raise LLMError("练习题生成需要配置 LLM API。")

        text = "\n".join(
            f"[{s['seq']}] {s.get('text_en', '')}" for s in segments[:20]
        )
        prompt = f"""基于以下英语听力内容生成 5 道练习题（3 道选择题 choice + 2 道填空题 blank）。
要求：
- 题目必须基于原文内容，答案明确。
- 选择题给出 4 个选项。
- 填空题挖去关键词。
只返回 JSON 数组：
[{{"type":"choice","question":"...","options":["A...","B...","C...","D..."],"answer":"A","explanation":"...","seq":0}}]

内容：
{text}
"""
        messages = [
            {"role": "system", "content": "你是英语听力教师，只返回 JSON 数组。"},
            {"role": "user", "content": prompt},
        ]
        data = llm_client.chat_json(messages, temperature=0.3)
        return data if isinstance(data, list) else []

    # ---------- 书本（以书本内容为唯一依据）----------
    def analyze_book_chapter(self, title: str, content: str) -> dict:
        """以书本章节内容为唯一依据，拆解长难句、语法、口语表达、重点词汇。
        明确要求不得编造原文没有的内容。"""
        if not content.strip():
            raise LLMError("该章节还没有原文内容，请先添加正文。")
        if not llm_client.available:
            raise LLMError("AI 拆解需要配置 LLM API。请在 backend/.env 设置 LLM_API_KEY（或用 Ollama）。")

        prompt = f"""你是英语语法教师。下面是一本书的章节原文，请**严格依据原文**进行学习拆解，
不要编造原文中不存在的句子或表达。

章节标题：{title}
章节原文：
\"\"\"{content[:8000]}\"\"\"

请只返回 JSON 格式：
{{
  "summary": "本章内容的中文概括（依据原文）",
  "grammar_points": [{{"point": "语法点名称", "example": "原文中的例句", "explanation": "中文讲解"}}],
  "long_sentences": [{{"sentence": "原文长难句原文", "structure": "句子结构拆解", "translation": "中文翻译"}}],
  "expressions": [{{"expression": "原文中的口语表达/固定搭配", "meaning": "中文含义", "example": "原句"}}]
}}
若原文较短，各项可只给 1-2 条；宁缺毋滥，不要编造。"""
        messages = [
            {"role": "system", "content": "你是严谨的英语语法教师，只依据给定原文分析，只返回 JSON。"},
            {"role": "user", "content": prompt},
        ]
        return llm_client.chat_json(messages, temperature=0.3)

    def generate_book_practices(self, title: str, content: str, count: int = 5) -> list[dict]:
        """以书本章节内容为唯一依据生成练习题（选择题 + 填空题）。"""
        if not content.strip():
            raise LLMError("该章节还没有原文内容，请先添加正文。")
        if not llm_client.available:
            raise LLMError("生成习题需要配置 LLM API。请在 backend/.env 设置 LLM_API_KEY（或用 Ollama）。")

        prompt = f"""你是英语教师。请**只依据下面这本书章节的原文**出 {count} 道练习题
（选择题 choice + 填空题 blank），答案必须能在原文中找到，不得编造。

章节标题：{title}
章节原文：
\"\"\"{content[:8000]}\"\"\"

只返回 JSON 数组：
[{{"type":"choice","question":"题干","options":["A...","B...","C...","D..."],"answer":"A","explanation":"解析（引用原文）"}},
 {{"type":"blank","question":"含 ____ 的句子（来自原文）","options":[],"answer":"挖空的词","explanation":"解析"}}]"""
        messages = [
            {"role": "system", "content": "你是英语教师，只依据原文出题，只返回 JSON 数组。"},
            {"role": "user", "content": prompt},
        ]
        data = llm_client.chat_json(messages, temperature=0.3)
        return data if isinstance(data, list) else []


def json_dumps(obj) -> str:
    import json
    return json.dumps(obj, ensure_ascii=False)


# 全局单例
learning_service = LearningService()
