"""
LLM 适配器测试（第五、六阶段）
用本地 mock OpenAI 兼容服务器验证：翻译、单词释义、生词提取、练习题生成的协议与解析逻辑。
注意：这是测试适配器代码的正确性，不是用 mock 冒充真实功能。
生产环境需配置真实 LLM API Key 或使用 Ollama 本地模型。
"""
import json
import threading
from http.server import HTTPServer, BaseHTTPRequestHandler

# ---------- Mock OpenAI 兼容服务器 ----------
class MockLLMHandler(BaseHTTPRequestHandler):
    def do_POST(self):
        length = int(self.headers.get("Content-Length", 0))
        body = json.loads(self.rfile.read(length))
        messages = body.get("messages", [])
        user_content = messages[-1].get("content", "") if messages else ""

        # 根据请求内容返回对应格式的 mock 响应（注意匹配顺序：特例优先）
        if "查询单词" in user_content:
            content = json.dumps({
                "word": "fellow", "phonetic": "/ˈfeloʊ/",
                "pos": "n./adj.", "meaning": "同伴；同胞", "example": "my fellow Americans"
            }, ensure_ascii=False)
        elif "翻译" in user_content and "逐句" in user_content:
            content = json.dumps([
                {"i": 0, "translation": "所以，我的美国同胞们，", "notes": None},
                {"i": 1, "translation": "不要问你的国家能为你做什么，", "notes": None},
                {"i": 2, "translation": "而要问你能为你的国家做什么。", "notes": "ask not what... 是经典修辞句式"},
            ], ensure_ascii=False)
        elif "练习题" in user_content or "choice" in user_content:
            content = json.dumps([
                {"type": "choice", "question": "演讲者鼓励人们做什么？",
                 "options": ["A. 问国家能做什么", "B. 问自己能为国家做什么", "C. 什么都不做", "D. 离开国家"],
                 "answer": "B", "explanation": "原文强调 ask what you can do for your country", "seq": 0}
            ], ensure_ascii=False)
        elif "音标" in user_content or "phonetic" in user_content:
            content = json.dumps([
                {"word": "americans", "phonetic": "/əˈmerɪkənz/", "pos": "n.", "meaning": "美国人"},
                {"word": "country", "phonetic": "/ˈkʌntri/", "pos": "n.", "meaning": "国家"},
            ], ensure_ascii=False)
        else:
            content = "这是一段测试总结。"

        response = {
            "choices": [{"message": {"role": "assistant", "content": content}}]
        }
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(json.dumps(response).encode())

    def log_message(self, *args):
        pass


def run_mock_server(port=19876):
    server = HTTPServer(("127.0.0.1", port), MockLLMHandler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return server


def test_llm_adapter():
    print("=== LLM 适配器测试（mock 协议验证）===")
    server = run_mock_server()

    # 重新配置全局 llm_client 指向 mock 服务器
    from app.services import llm_client as llm_module
    llm_client = llm_module.LLMClient()
    llm_client.base_url = "http://127.0.0.1:19876/v1"
    llm_client.api_key = "test-key"
    llm_client.model = "mock-model"
    llm_module.llm_client = llm_client

    from app.services.translation import translation_service
    from app.services.learning_service import learning_service

    # 1. 翻译测试
    print("\n[1] 逐句翻译测试")
    segments = [
        {"text_en": "So, my fellow Americans,"},
        {"text_en": "ask not what your country can do for you,"},
        {"text_en": "ask what you can do for your country."},
    ]
    translations = translation_service.translate_segments(segments)
    assert len(translations) == 3
    assert translations[0].text_zh == "所以，我的美国同胞们，"
    assert translations[2].notes is not None
    print(f"  ✅ 翻译成功: {translations[0].text_zh}")
    print(f"  ✅ 俚语解释: {translations[2].notes}")

    # 2. 单词释义测试
    print("\n[2] 单词释义测试")
    info = translation_service.explain_word("fellow", "my fellow Americans")
    assert info["phonetic"] == "/ˈfeloʊ/"
    print(f"  ✅ 释义成功: {info['word']} {info['phonetic']} {info['meaning']}")

    # 3. 生词提取测试
    print("\n[3] 生词提取测试")
    vocab = learning_service.extract_vocabulary([
        {"text_en": "My fellow Americans, ask not what your country can do for you."},
        {"text_en": "Ask what you can do for your country."},
    ])
    assert len(vocab) > 0
    assert vocab[0]["frequency"] >= 1
    print(f"  ✅ 提取 {len(vocab)} 个生词，首词: {vocab[0]['word']} (词频 {vocab[0]['frequency']})")

    # 4. 练习题生成测试
    print("\n[4] 练习题生成测试")
    practices = learning_service.generate_practices([
        {"seq": 0, "text_en": "ask not what your country can do for you"}
    ])
    assert len(practices) > 0
    assert practices[0]["type"] == "choice"
    print(f"  ✅ 生成 {len(practices)} 道题: {practices[0]['question']}")

    server.shutdown()
    print("\n✅ LLM 适配器全部测试通过（协议与解析逻辑正确）")


if __name__ == "__main__":
    test_llm_adapter()
