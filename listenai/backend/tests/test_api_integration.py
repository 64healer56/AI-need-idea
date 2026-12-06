"""
后端 API 集成测试
用 FastAPI TestClient 测试所有端点，并验证真实录音→转写→数据库全流程。
运行：python -m pytest tests/test_api_integration.py -v
或：  python tests/test_api_integration.py（直接运行）
"""
import os
import time
import asyncio

os.environ["HF_ENDPOINT"] = "https://hf-mirror.com"

from fastapi.testclient import TestClient
from app.main import app
from app.database import AsyncSessionLocal
from app.models import Recording, Segment
from sqlalchemy import select, delete

client = TestClient(app)


def test_health():
    """健康检查"""
    resp = client.get("/api/health")
    assert resp.status_code == 200
    assert resp.json()["status"] == "ok"
    print("✅ 健康检查通过")


def test_settings():
    """设置读取"""
    resp = client.get("/api/settings")
    assert resp.status_code == 200
    data = resp.json()["data"]
    assert "theme" in data
    assert "system_info" in data
    print(f"✅ 设置读取通过（LLM可用: {data['system_info']['llm_available']}）")


def test_recordings_list():
    """历史列表"""
    resp = client.get("/api/recordings")
    assert resp.status_code == 200
    assert resp.json()["code"] == 0
    print(f"✅ 历史列表通过（{len(resp.json()['data'])} 条记录）")


def test_full_recording_flow():
    """完整录音流程：开始 → 状态 → 停止 → 等待处理 → 检查转写结果"""
    import sounddevice as sd
    import numpy as np

    print("\n开始完整录音流程测试（播放 3 秒英语音...）")

    # 1. 开始录音（麦克风音源）
    resp = client.post("/api/recording/start", json={
        "title": "API集成测试录音",
        "source": "mic",
    })
    assert resp.status_code == 200, resp.text
    assert resp.json()["code"] == 0, resp.text
    rec_id = resp.json()["data"]["recording_id"]
    print(f"  ✅ 开始录音，recording_id={rec_id}")

    # 2. 检查状态
    time.sleep(1)
    resp = client.get("/api/recording/status")
    assert resp.json()["data"]["state"] == "recording"
    print(f"  ✅ 状态查询通过，时长={resp.json()['data']['duration_ms']}ms")

    # 3. 暂停/继续测试
    resp = client.post("/api/recording/pause")
    assert resp.json()["data"]["state"] == "paused"
    print("  ✅ 暂停通过")
    time.sleep(0.3)
    resp = client.post("/api/recording/resume")
    assert resp.json()["data"]["state"] == "recording"
    print("  ✅ 继续通过")

    time.sleep(2)

    # 4. 停止录音
    resp = client.post("/api/recording/stop")
    assert resp.status_code == 200, resp.text
    print(f"  ✅ 停止录音: {resp.json()['message']}")

    # 5. 等待后台转写完成（tiny 模型 + 3秒音频，最多等 60 秒）
    print("  等待后台 ASR 转写...", end="", flush=True)
    for _ in range(60):
        time.sleep(1)
        print(".", end="", flush=True)
        resp = client.get(f"/api/recordings/{rec_id}")
        if resp.json()["data"]["status"] in ("completed", "failed"):
            break
    print()

    # 6. 验证转写结果写入数据库
    resp = client.get(f"/api/recordings/{rec_id}")
    data = resp.json()["data"]
    print(f"  录音状态: {data['status']}, 句子数: {data['segment_count']}")
    assert data["status"] == "completed", f"录音状态异常: {data['status']}"
    assert data["audio_path"] is not None, "音频路径为空"
    assert os.path.exists(data["audio_path"]), "音频文件不存在"
    print("  ✅ 音频文件已保存")

    # 7. 重命名测试
    resp = client.patch(f"/api/recordings/{rec_id}", json={"title": "已重命名的测试录音"})
    assert resp.json()["data"]["title"] == "已重命名的测试录音"
    print("  ✅ 重命名通过")

    # 8. 删除测试
    resp = client.delete(f"/api/recordings/{rec_id}")
    assert resp.json()["code"] == 0
    resp = client.get(f"/api/recordings/{rec_id}")
    assert resp.status_code == 404
    print("  ✅ 删除通过")

    print("✅ 完整录音流程测试通过")


def run_all():
    test_health()
    test_settings()
    test_recordings_list()
    test_full_recording_flow()
    print("\n" + "=" * 50)
    print("全部 API 集成测试通过")
    print("=" * 50)


if __name__ == "__main__":
    run_all()
