"""
ListenAI 全局配置管理
所有配置均可通过 .env 文件或环境变量覆盖，支持运行时通过 /api/settings 修改部分项。
"""
from __future__ import annotations

import os
from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict

# 中国大陆网络环境：默认使用 HuggingFace 镜像下载 Whisper 模型
# 用户可通过环境变量 HF_ENDPOINT 覆盖（如设置为官方源）
if not os.environ.get("HF_ENDPOINT"):
    os.environ["HF_ENDPOINT"] = "https://hf-mirror.com"

# 项目根目录（backend/）
BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"
AUDIO_DIR = DATA_DIR / "audio"
DB_PATH = DATA_DIR / "listenai.db"

for _d in (DATA_DIR, AUDIO_DIR):
    _d.mkdir(parents=True, exist_ok=True)


class Settings(BaseSettings):
    """应用配置，读取 .env，缺失时使用默认值。"""

    model_config = SettingsConfigDict(
        env_file=BASE_DIR / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # ---- 服务 ----
    host: str = "127.0.0.1"
    port: int = 8000
    app_name: str = "ListenAI"

    # ---- 数据库 ----
    database_url: str = f"sqlite+aiosqlite:///{DB_PATH}"

    # ---- 录音 ----
    sample_rate: int = 16000          # ASR 标准采样率
    channels: int = 1                 # 单声道
    segment_seconds: int = 30         # 分段保存时长（秒）
    default_audio_source: str = "system"  # mic / system / both

    # ---- ASR ----
    whisper_model: str = "small"      # tiny/base/small/medium/large-v3
    whisper_device: str = "cpu"       # cpu / cuda
    whisper_compute_type: str = "int8"  # CPU 用 int8，GPU 用 float16
    whisper_language: str = "en"
    vad_enabled: bool = True

    # ---- LLM（OpenAI 兼容协议）----
    llm_base_url: str = "https://api.openai.com/v1"
    llm_api_key: str = ""
    llm_model: str = "gpt-4o-mini"
    llm_timeout: int = 60
    llm_temperature: float = 0.3

    # ---- 说话人分离（可选，需 HF token）----
    hf_token: str = ""
    diarization_enabled: bool = False

    @property
    def llm_available(self) -> bool:
        return bool(self.llm_api_key.strip())


settings = Settings()
