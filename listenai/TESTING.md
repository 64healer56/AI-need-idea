# ListenAI 测试说明

---

## 测试环境

- Windows 10/11
- Python 3.13（venv 环境）
- 无需 GPU

---

## 第一阶段：技术可行性验证

```bash
cd backend
.venv\Scripts\python tests\probe_audio_devices.py
```

验证项：
- 麦克风输入设备检测
- WASAPI 环回设备检测与实际采集
- 立体声混音备选设备

**本机实测结果**：12 个麦克风设备；环回设备采集 4800 帧成功；立体声混音设备可用。详见 `backend/tests/REPORT_PHASE1.md`。

---

## 第二阶段：数据库测试

```bash
.venv\Scripts\python -c "
import asyncio
from app.database import init_db, AsyncSessionLocal
from app.models import Recording, Segment, Word
# 见 REPORT_PHASE1.md 中的完整测试代码
"
```

验证建表、写入、关联查询、清理。

---

## 第三阶段：录音功能测试

### 麦克风录音

```bash
.venv\Scripts\python -c "
import time
from app.services.audio_capture import capture_service
capture_service.start(recording_id=1, source='mic')
time.sleep(3)
s = capture_service.stop()
print(s.accumulated_ms, s.segment_files)
"
```

验证：生成有效 WAV 文件，时长正确。

### 系统音频环回（关键测试）

播放一段音频，同时录制，验证捕获到非零信号：

```bash
.venv\Scripts\python -c "
import time, numpy as np, sounddevice as sd
from app.services.audio_capture import capture_service
peaks = []
capture_service.on_chunk(lambda c: peaks.append(float(np.abs(c.data).max())))
s = capture_service.start(recording_id=2, source='system')
t = np.linspace(0, 3, 48000, endpoint=False)
sd.play((np.sin(2*np.pi*440*t)*0.3).astype('float32'), 16000)
sd.wait()
capture_service.stop()
print('捕获峰值:', max(peaks))  # 应 > 0.001
"
```

**本机实测**：峰值 0.212，环回捕获成功。

---

## 第四阶段：ASR 转写测试

测试音频：`backend/data/audio/jfk.flac`（OpenAI 官方 Whisper 测试音频，JFK 演讲）

```bash
.venv\Scripts\python -c "
from app.services.asr_service import asr_service
asr_service.load_model('tiny')
segs = asr_service.transcribe_file('data/audio/jfk.flac')
for s in segs:
    print(f'[{s.start_ms/1000:.1f}s] {s.text}')
"
```

**预期输出**：
```
[0.0s] And so my fellow Americans, ask not what your country can do for you, ask what you can do for your country.
```

验证点：英文准确、标点正确、句子边界正确、时间戳准确。

---

## 第五、六阶段：LLM 适配器测试

```bash
.venv\Scripts\python -m tests.test_llm_adapter
```

用本地 mock OpenAI 兼容服务器验证：
- 逐句翻译解析
- 俚语解释
- 单词释义（音标/词性/例句）
- 生词提取
- 练习题生成

**注意**：这是验证适配器代码协议正确性，不是用 mock 冒充真实功能。生产环境需配置真实 LLM API。

---

## 端到端集成测试

### 启动服务

```bash
# 终端 1
cd backend
.venv\Scripts\python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

### 真实 HTTP 测试流程

1. `POST /api/recording/start` `{ "source": "system" }`
2. 播放英语音频到扬声器
3. `POST /api/recording/stop`（立即返回）
4. 轮询 `GET /api/recordings/{id}` 直到 `status == "completed"`
5. 检查 `segments` 中的英文转写与时间戳

**本机实测结果**：
```
录音 4.5 秒 → 后台 ASR 1.2 秒 → status=completed, 1 个句子
[0.5s] And so, my fellow Americans, ask...
```

---

## 已发现并修复的问题

| 问题 | 修复 |
|---|---|
| SQLAlchemy async 缺 greenlet | 改用 `sqlalchemy[asyncio]` |
| soundcard 环回 API 用法错误 | 用 `get_microphone(include_loopback=True)` |
| huggingface.co 下载失败（国内网络） | 默认配置 hf-mirror.com 镜像 |
| PyAV 19.x 与 faster-whisper 1.2.1 不兼容 | 用 soundfile 解码为 numpy 数组传入，绕开 PyAV |
| 重采样函数不支持多声道 | 修复 `resample` 逐声道插值 |
| TestClient 同步执行 BackgroundTasks 导致测试卡住 | 改用真实 uvicorn 服务 + HTTP 测试 |
| 旧服务进程残留占用端口 | 测试前用 taskkill 清理旧进程 |
| 未分层 `* { padding: 0 }` 重置覆盖了 Tailwind 工具类 | 删除该重置，依赖 Tailwind v4 preflight |

---

## 第二阶段：UI 视觉与交互测试

### 构建测试
```bash
cd frontend
npm install
npm run build        # tsc + vite build，零错误
```

### 浏览器截图测试（Playwright）
```bash
node screenshot.mjs  # 截取 5 个桌面页 + 2 个移动页
```
结果：全部页面渲染成功，**控制台零错误**。

### 真实交互测试
用 Playwright 点击验证：
1. 点击 `START RECORDING` → 状态显示 RECORDING ✅
2. 点击暂停 → PAUSED ✅
3. 点击继续 → RECORDING ✅
4. 点击结束并转写 → 自动跳转 `/transcript/{id}` ✅
5. 播放 JFK 演讲音频期间录音 → 转写出真实英文句子（"and so my fellow americans" 等）✅
6. 未配置 LLM 时，翻译位置显示明确的配置提示，未伪造内容 ✅

### 修复的布局问题
- `* { padding: 0 }` 未分层 CSS 覆盖了 Tailwind 的 `pt-*`/`px-*` 工具类，导致录音页顶部元素被导航栏遮挡。删除该重置后，padding 正常生效（`main` 的 `paddingTop` 从 0px 恢复为 96px）。

---

## 蓝牙耳机环回问题诊断与修复（新增）

### 问题现象
用户戴蓝牙耳机（TWS）时系统音频录不到、转写空白。

### 根因
Windows 给蓝牙耳机创建两个同名端点：
- `isloopback=True`：真正的系统音频环回（`id` 形如 `{0.0.0....}`）
- `isloopback=False`：耳机内置麦克风（`id` 形如 `{0.0.1....}`）

旧代码 `get_microphone(id=str(speaker.name))` 按名字匹配，拿到了麦克风 → 录到静音（RMS=0.000135）。诊断脚本 `tests/diagnose_headphone.py`、`tests/diagnose_loopback_id.py` 定位了这一点。

### 修复
`audio_capture.py` 新增 `_find_loopback()`：优先按 `speaker.id` 精确匹配 `isloopback=True` 的环回设备，并按名字兜底，绝不返回内置麦克风；无环回端点时明确报错并提示切换 A2DP 模式/用导入功能。

### 验证
- 按 ID 匹配后同一蓝牙耳机环回 RMS=0.1008（此前 0.0001）。
- 戴耳机状态下真实录音 JFK 音频 6 秒 → 后台转写完成，识别出英文句子，`source=system`，状态 `completed`。

---

## 音频导入功能测试（新增）

### 后端 API 端到端
- `POST /api/import/audio` 上传 `jfk.flac`（11 秒，44100Hz/双声道）→ 返回 `recording_id`，`source=file`。
- 后台 ASR 转写出 2 句："And so, my fellow Americans, ask not what your country can do for you." / "Ask what you can do for your country."，带时间戳，状态 `completed`。
- 格式校验：不支持的扩展名返回 400 并列出支持格式；空文件、超 500MB 均拒绝。
- 解码失败时删除已写文件与数据库记录，不留下脏数据。

### 浏览器交互（Playwright）
- 录音页底部导入面板存在 → 选择文件 → 文件名显示 → 点「开始转写」→ 自动跳转 `/transcript/{id}`，零页面错误。
- 转写完成后字幕页正确显示英文原文、时间戳、PLAY/SAVE/COPY 按钮与 WORD INSIGHT 面板；
- 首页「IMPORT AUDIO」快捷入口可点击选文件。

---

## 测试状态

| 阶段 | 状态 |
|---|---|
| 1 架构与技术验证 | ✅ 通过 |
| 2 UI | ✅ 通过（Cinematic Editorial 风格，浏览器截图+交互验证） |
| 3 录音 | ✅ 通过（麦克风 + 系统环回） |
| 4 ASR | ✅ 通过（JFK 演讲准确转写） |
| 5 翻译 | ✅ 适配器测试通过（需真实 API 才能翻译实际内容） |
| 6 AI 学习 | ✅ 适配器测试通过（需真实 API） |
| 7 历史管理 | ✅ 通过（CRUD + 端到端写库） |
| 8 文档 | ✅ 本文件 |
| 9 音频导入转写 | ✅ 通过（API + 浏览器交互 + JFK 实测转写） |
| 10 蓝牙耳机系统音频 | ✅ 已修复并实测（按ID匹配环回，戴耳机录音转写成功） |

**说明**：翻译与 AI 学习在未提供 LLM API Key 时不会伪造结果，而是明确返回配置提示。这是诚实的设计，不是功能缺失。
