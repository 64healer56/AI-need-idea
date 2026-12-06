"""
书本学习链路集成测试：mock OpenAI 兼容 LLM，验证
添加书本 -> AI 拆解 -> 生成习题 -> 答题判定 -> 完成度进度。
用临时数据库，不污染用户数据。
"""
from __future__ import annotations

import json
import os
import sys
import tempfile
import threading
from http.server import HTTPServer, BaseHTTPRequestHandler
from pathlib import Path

# 确保 backend 根目录在导入路径中
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

# 临时数据库 + mock LLM 环境变量（必须在 import app 前设置）
TMP_DB = Path(tempfile.gettempdir()) / "listenai_books_test.db"
TMP_DB.unlink(missing_ok=True)
os.environ["DATABASE_URL"] = f"sqlite+aiosqlite:///{TMP_DB}"
import socket
_s = socket.socket()
_s.bind(("127.0.0.1", 0))
MOCK_PORT = _s.getsockname()[1]
_s.close()
os.environ["LLM_BASE_URL"] = f"http://127.0.0.1:{MOCK_PORT}/v1"
os.environ["LLM_API_KEY"] = "test-key"
os.environ["LLM_MODEL"] = "mock-model"


class MockLLM(BaseHTTPRequestHandler):
    def do_POST(self):
        length = int(self.headers.get("Content-Length", 0))
        body = json.loads(self.rfile.read(length))
        prompt = body["messages"][-1]["content"]

        if "grammar_points" in prompt:
            content = json.dumps({
                "summary": "本章讲了一只敏捷的狐狸跳过懒狗。",
                "grammar_points": [
                    {"point": "形容词修饰名词", "example": "quick brown fox", "explanation": "两个形容词并列修饰 fox"}
                ],
                "long_sentences": [
                    {"sentence": "The quick brown fox jumps over the lazy dog.",
                     "structure": "主语+谓语+宾语", "translation": "敏捷的棕色狐狸跳过了懒狗。"}
                ],
                "expressions": [
                    {"expression": "jump over", "meaning": "跳过", "example": "jumps over the lazy dog"}
                ],
            }, ensure_ascii=False)
        elif '"type":"choice"' in prompt or "choice" in prompt:
            content = json.dumps([
                {"type": "choice", "question": "fox 做了什么？",
                 "options": ["A. sleeps", "B. jumps over the dog", "C. eats", "D. runs"],
                 "answer": "B", "explanation": "原文 jumps over the lazy dog"},
                {"type": "blank", "question": "The quick ____ fox.", "options": [],
                 "answer": "brown", "explanation": "原文 quick brown fox"},
            ], ensure_ascii=False)
        else:
            content = "{}"

        resp = {"choices": [{"message": {"role": "assistant", "content": content}}]}
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(json.dumps(resp).encode())

    def log_message(self, *args):
        pass


def main():
    server = HTTPServer(("127.0.0.1", MOCK_PORT), MockLLM)
    threading.Thread(target=server.serve_forever, daemon=True).start()

    from fastapi.testclient import TestClient
    from app.main import app

    with TestClient(app) as client:
        # 1. 添加书本（含两节）
        r = client.post("/api/books", json={
            "title": "Mock Book",
            "chapters": [
                {"title": "Lesson 1", "content": "The quick brown fox jumps over the lazy dog."},
                {"title": "Lesson 2", "content": "Practise makes perfect."},
            ],
        }).json()
        assert r["code"] == 0, r
        book_id = r["data"]["id"]
        chapters = client.get(f"/api/books/{book_id}").json()["data"]["chapters"]
        ch1 = chapters[0]["id"]
        print(f"[1] 书本添加成功 id={book_id}, {len(chapters)} 节")

        # 2. AI 拆解
        r = client.post(f"/api/books/{book_id}/chapters/{ch1}/analyze").json()
        assert r["code"] == 0, r
        assert r["data"]["long_sentences"][0]["sentence"]
        detail = client.get(f"/api/books/{book_id}").json()["data"]
        assert detail["chapters"][0]["has_analysis"] is True
        print(f"[2] AI 拆解成功，summary={r['data']['summary']}")

        # 3. 生成习题并确认写库
        r = client.post(f"/api/books/{book_id}/chapters/{ch1}/practice").json()
        assert r["code"] == 0, r
        assert len(r["data"]) == 2, r
        practices = client.get(f"/api/books/{book_id}/practices?chapter_id={ch1}").json()["data"]
        assert len(practices) == 2
        print(f"[3] 习题生成成功 {len(practices)} 道")

        # 4. 答题判定
        pid = practices[0]["id"]
        r = client.post(f"/api/books/{book_id}/practices/{pid}/answer", json={"answer": "B"}).json()
        assert r["code"] == 0 and r["data"]["correct"] is True, r
        r2 = client.post(f"/api/books/{book_id}/practices/{pid}/answer", json={"answer": "A"}).json()
        assert r2["data"]["correct"] is False, r2
        print("[4] 答题判定正确（对/错均正确识别）")

        # 5. 完成度进度
        r = client.post(f"/api/books/{book_id}/chapters/{ch1}/complete").json()
        assert r["data"]["completed_chapters"] == 1 and r["data"]["progress"] == 50, r
        r = client.get("/api/books").json()["data"][0]
        assert r["progress"] == 50
        print(f"[5] 完成度进度正确 {r['completed_chapters']}/{r['total_chapters']} = {r['progress']}%")

    server.shutdown()
    # 临时库由引擎持有文件句柄，Windows 下延时释放；下次运行开头会清理，无需在此删除
    print("\n✅ 书本学习全链路测试通过")


if __name__ == "__main__":
    main()
