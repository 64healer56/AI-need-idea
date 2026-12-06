"""
LLM 客户端适配器（第五阶段）
支持任何 OpenAI 兼容 API：OpenAI / DeepSeek / 通义千问 / Ollama / 本地模型。
通过配置切换，业务层不依赖具体厂商。
"""
from __future__ import annotations

import json
import re
from typing import Any

import httpx

from app.config import settings
from app.auth import current_llm


class LLMError(Exception):
    pass


class LLMClient:
    """OpenAI 兼容协议客户端。

    每次调用时优先使用「当前请求用户」在「我的」页填的配置，
    未配置则回退到后端 .env 的全局配置。
    """

    def __init__(self):
        self.timeout = settings.llm_timeout

    def _params(self) -> tuple[str, str, str]:
        u = current_llm()
        if u.from_user:
            return (
                (u.base_url or settings.llm_base_url).rstrip("/"),
                u.api_key,
                u.model or settings.llm_model,
            )
        return settings.llm_base_url.rstrip("/"), settings.llm_api_key, settings.llm_model

    @property
    def available(self) -> bool:
        _, key, _ = self._params()
        return bool(key.strip())

    def chat(
        self,
        messages: list[dict[str, str]],
        temperature: float | None = None,
        response_format: dict | None = None,
    ) -> str:
        """同步调用聊天补全接口，返回文本内容"""
        if not self.available:
            raise LLMError(
                "未配置 LLM API Key。请在「我的 → AI 服务」里填入自己的 Key，"
                "或在 backend/.env 设置全局 LLM_API_KEY（见 SETUP.md）。"
            )

        base_url, api_key, model = self._params()
        payload: dict[str, Any] = {
            "model": model,
            "messages": messages,
            "temperature": temperature if temperature is not None else settings.llm_temperature,
        }
        if response_format:
            payload["response_format"] = response_format

        headers = {
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
        }

        try:
            with httpx.Client(timeout=self.timeout) as client:
                resp = client.post(
                    f"{base_url}/chat/completions",
                    json=payload,
                    headers=headers,
                )
                resp.raise_for_status()
                data = resp.json()
                return data["choices"][0]["message"]["content"]
        except httpx.HTTPStatusError as e:
            raise LLMError(f"LLM API 返回错误 {e.response.status_code}: {e.response.text[:200]}")
        except Exception as e:
            raise LLMError(f"LLM API 调用失败: {type(e).__name__}: {e}")

    def chat_json(self, messages: list[dict[str, str]], temperature: float = 0.2) -> Any:
        """调用 LLM 并解析 JSON 响应（带容错：自动提取代码块中的 JSON）"""
        text = self.chat(messages, temperature=temperature)
        return parse_json_response(text)


def parse_json_response(text: str) -> Any:
    """从 LLM 响应中提取 JSON（兼容 markdown 代码块包裹）"""
    text = text.strip()
    # 去掉 ```json ... ``` 包裹
    match = re.search(r"```(?:json)?\s*([\s\S]*?)```", text)
    if match:
        text = match.group(1).strip()
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        # 尝试找到第一个 { 或 [ 到最后一个 } 或 ]
        for open_ch, close_ch in (("{", "}"), ("[", "]")):
            start = text.find(open_ch)
            end = text.rfind(close_ch)
            if start != -1 and end > start:
                try:
                    return json.loads(text[start:end + 1])
                except json.JSONDecodeError:
                    continue
        raise LLMError(f"LLM 返回的 JSON 无法解析: {text[:300]}")


# 全局单例
llm_client = LLMClient()
