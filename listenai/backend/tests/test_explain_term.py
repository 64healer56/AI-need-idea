"""验证单词/短语/固定搭配/习语查询的结构化输出（mock LLM，零外部依赖）。"""
import json
import os
import socket
import sys
import threading
from http.server import HTTPServer, BaseHTTPRequestHandler

BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, BACKEND_DIR)

# 用临时空闲端口，避免与占用端口冲突
_s = socket.socket()
_s.bind(("127.0.0.1", 0))
PORT = _s.getsockname()[1]
_s.close()

os.environ["LLM_BASE_URL"] = f"http://127.0.0.1:{PORT}/v1"
os.environ["LLM_API_KEY"] = "test-key"
os.environ["LLM_MODEL"] = "mock"


class MockLLM(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def do_POST(self):
        n = int(self.headers.get("content-length", 0))
        body = json.loads(self.rfile.read(n))
        user = next((m["content"] for m in body["messages"] if m["role"] == "user"), "")
        # 根据查询项返回对应类型的数据（单词判定优先，避免上下文干扰）
        if "查询单词 'economy'" in user:
            out = {
                "term": "economy", "type": "word", "phonetic": "/ɪˈkɒnəmi/",
                "pos": "n.", "meaning": "经济；经济体系",
                "literal": "", "usage": "指一个地区的生产与分配体系。", "structure": "",
                "example": "The internet economy is growing fast.", "collocations": ["market economy"],
            }
        elif "based on" in user:
            out = {
                "term": "based on", "type": "phrase", "phonetic": "/beɪst ɒn/",
                "pos": "动词短语", "meaning": "以……为基础；取决于",
                "literal": "建立在……之上", "usage": "常用于 be based on 结构，表示某事物以另一事物为依据。",
                "structure": "过去分词 based + 介词 on + 名词",
                "example": "The internet economy is based on information.",
                "collocations": ["be based on", "based largely on", "on the basis of"],
            }
        elif "once in a blue moon" in user:
            out = {
                "term": "once in a blue moon", "type": "idiom", "phonetic": "—",
                "pos": "习语", "meaning": "极少；千载难逢",
                "literal": "蓝月亮出现时（比喻罕见）",
                "usage": "口语中表示某事很少发生，常作时间状语。",
                "structure": "固定习语，不可逐词改写",
                "example": "I only eat fast food once in a blue moon.",
                "collocations": ["rarely", "hardly ever"],
            }
        else:
            out = {
                "term": "unknown", "type": "phrase", "phonetic": "—", "pos": "—",
                "meaning": "—", "literal": "", "usage": "", "structure": "",
                "example": "", "collocations": [],
            }
        data = json.dumps({
            "id": "mock", "object": "chat.completion", "created": 0, "model": "mock",
            "choices": [{"index": 0, "message": {"role": "assistant", "content": json.dumps(out, ensure_ascii=False)}, "finish_reason": "stop"}],
        }).encode()
        self.send_response(200)
        self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)


server = HTTPServer(("127.0.0.1", PORT), MockLLM)
threading.Thread(target=server.serve_forever, daemon=True).start()

from app.services.translation import translation_service

cases = [
    ("based on", "The internet economy is based on information.", "phrase"),
    ("once in a blue moon", "I eat it once in a blue moon.", "idiom"),
    ("economy", "The internet economy is based on information.", "word"),
]
for term, ctx, expected_type in cases:
    r = translation_service.explain_term(term, ctx)
    assert r["type"] == expected_type, (term, r["type"], expected_type)
    for field in ("term", "word", "phonetic", "pos", "meaning", "literal", "usage", "structure", "example", "collocations"):
        assert field in r, (term, field)
    assert isinstance(r["collocations"], list), (term, r["collocations"])
    print(f"OK {term!r} -> {r['type']} | {r['meaning']} | collocations={len(r['collocations'])}")

server.shutdown()
print("\n全部查询类型测试通过")
