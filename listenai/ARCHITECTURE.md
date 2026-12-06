# ListenAI 架构设计文档（第一阶段）

> 版本：v1.0 · 日期：2026-11-30 · 状态：已确认技术选型
> 目标：一款真正可用的、可在后台录制系统/麦克风英语音频并自动转写翻译的 AI 听力学习软件。

---

## 1. 项目定位与核心约束

ListenAI 不是一个网页 Demo，而是一套**本地优先（Local-first）的桌面应用**：

- 用户在 Windows 上打开浏览器播放英语听力、看视频或用其他软件时，ListenAI 在**后台持续录音**；
- 音频经本地 ASR 转为英文文本（带时间戳），再经 LLM 逐句翻译成中文；
- 所有数据（音频、转写、翻译、学习资料）**默认存储在本地 SQLite + 本地文件系统**，不上传云端；
- 前端是本地浏览器访问的 Web UI，后端是常驻的 Python 服务，二者通过 HTTP + WebSocket 通信。

### 1.1 必须正视的系统限制（我不会虚构能力）

| 能力 | Windows 桌面 | 浏览器 Web | Android | iOS |
|---|---|---|---|---|
| 麦克风录音 | ✅ 真实可用 | ✅ 需用户授权 | ✅ 需授权 | ✅ 需授权 |
| 系统音频（他人 App/网页声音） | ✅ WASAPI 环回，真实可用 | ⚠️ 仅 `getDisplayMedia` 手动共享单个标签页，无法静默跨应用 | ⚠️ Android 10+ MediaProjection，目标 App 可拒绝 | ❌ 沙盒禁止，无解 |
| 真后台运行 | ✅ 独立进程常驻 | ❌ 标签页关闭即停止 | ✅ 前台服务 | ⚠️ 受限 |
| 悬浮窗 | ✅ 置顶小窗实现 | ❌ 浏览器无此能力 | ✅ 悬浮权限 | ❌ |

**结论**：只有 Windows 桌面端能完整满足"边用其他软件边后台录系统音频"。因此本项目以 Windows 为主目标平台；浏览器端仅作为 UI 呈现层与麦克风/标签页共享的补充入口；iOS 端只能做麦克风录音，此限制会在产品中明确告知用户。

---

## 2. 整体架构

```
┌────────────────────────────────────────────────────────────────┐
│  表现层  React 19 + Vite 7 + TypeScript + Tailwind CSS 4       │
│  页面：首页 / 录音 / 双语字幕 / AI学习 / 历史 / 我的             │
│  全局：悬浮窗控制条、深浅色主题、响应式布局、WebSocket 实时字幕   │
└───────────────────┬────────────────────────────────────────────┘
                    │ REST (JSON) + WebSocket (实时转写推送)
┌───────────────────▼────────────────────────────────────────────┐
│  应用层  Python 3.13 + FastAPI + Uvicorn                       │
│  api/        路由与请求校验（Pydantic）                          │
│  services/   业务逻辑（录音、ASR、翻译、学习、词典）               │
│  models/     SQLAlchemy ORM（SQLite）                           │
│  config.py   环境变量与本地配置                                  │
└───────┬──────────────┬──────────────┬──────────────┬───────────┘
        │              │              │              │
┌───────▼──────┐ ┌──────▼──────┐ ┌─────▼──────┐ ┌─────▼──────────┐
│ 音频捕获模块  │ │ ASR 模块     │ │ 翻译/AI 模块│ │ 存储模块        │
│ sounddevice  │ │ faster-     │ │ LLM 适配层  │ │ SQLite          │
│ (麦克风)      │ │ whisper     │ │ (OpenAI兼容)│ │ 本地音频文件     │
│ soundcard    │ │ (CPU int8)  │ │ 词典降级    │ │ 分段存储        │
│ (WASAPI环回) │ │ VAD 分段    │ │             │ │                 │
└──────────────┘ └─────────────┘ └────────────┘ └────────────────┘
```

### 2.1 技术选型理由

| 组件 | 选型 | 理由 |
|---|---|---|
| 前端框架 | React 19 + Vite 7 + TS | 生态成熟、HMR 快、类型安全，符合你的要求 |
| 样式 | Tailwind CSS 4 | 快速实现设计系统，配合 CSS 变量做主题切换 |
| 后端 | Python 3.13 + FastAPI | AI 生态最全，异步支持 WebSocket，类型友好 |
| 数据库 | SQLite（SQLAlchemy） | 本地优先、零运维，后期可平滑切 PostgreSQL |
| ASR | faster-whisper（CTranslate2） | 比原版 Whisper 快 4-5x，CPU int8 可跑，带词级时间戳 |
| VAD | silero-vad / WebRTC VAD | 语音分段，避免长音频一次性推理，实现"准实时" |
| 翻译/AI | OpenAI 兼容 API 适配器 | 可换 DeepSeek/通义/Ollama，解耦具体厂商 |
| 系统音频 | soundcard（WASAPI Loopback） | Windows 原生环回，无需虚拟声卡即可捕获扬声器输出 |
| 麦克风 | sounddevice | 跨平台、稳定、回调式采集 |
| 音频编码 | soundfile + pydub(lame) | WAV 无损存储，可选 MP3 导出压缩 |
| 实时通道 | WebSocket | 转写结果逐句推送到前端，无需轮询 |

### 2.2 无 GPU 环境下的性能策略

当前机器无 NVIDIA GPU，faster-whisper 走 CPU。针对性设计：

1. **默认模型 `small` + int8 量化**：CPU 上约为实时速度的 1-2x，可接受；提供 `tiny`/`base`/`medium` 档位在设置里切换。
2. **VAD 预切分**：只在有语音的片段做推理，静音不浪费算力。
3. **滑动窗口增量转写**：每积累 5-8 秒语音推理一次，用 `condition_on_previous_text` 承接上下文，避免整段长音频阻塞。
4. **转写与录音解耦**：录音线程独立写盘，ASR 是消费者，二者通过队列通信，录音绝不因 ASR 慢而中断。

---

## 3. 模块职责

### 3.1 后端模块

```
backend/app/
├── main.py              # FastAPI 应用入口、CORS、静态托管、WebSocket
├── config.py            # 配置：模型档位、LLM key/base_url、录音参数、路径
├── database.py          # 引擎、Session、初始化
├── models.py            # ORM：Recording / Segment / Word / Practice / Setting
├── schemas.py           # Pydantic 请求/响应模型
├── api/
│   ├── recording.py     # 录音控制：start/pause/resume/stop/status + 实时流
│   ├── recordings.py    # 历史记录 CRUD + 搜索/导出/重新翻译
│   ├── transcript.py    # 单段/整段重新转写
│   ├── learning.py      # 生词、语法、练习生成
│   ├── words.py         # 单词本 CRUD
│   └── settings.py      # 配置读写
├── services/
│   ├── audio_capture.py # 录音核心：麦克风 + WASAPI 环回 + 分段写盘
│   ├── asr_service.py   # faster-whisper 加载、VAD 分段、转写、说话人分离(可选)
│   ├── llm_client.py    # OpenAI 兼容协议客户端，超时/重试/流式
│   ├── translation.py   # 逐句翻译 + 俚语/多义词上下文处理
│   ├── dictionary.py    # 单词释义/音标/词性，本地词库 + LLM 兜底
│   ├── learning_service.py # 生词抽取、语法分析、练习题生成
│   └── audio_export.py  # WAV/MP3 导出、句子裁剪播放
└── utils/
    ├── timefmt.py       # 时间戳格式化
    └── audio_utils.py   # 重采样、声道合并、音量归一化
```

### 3.2 前端模块

```
frontend/src/
├── api/           # fetch 封装，类型化 API 调用
├── hooks/         # useRecorder / useTranscript / useTheme / useWebSocket
├── store/         # Zustand 全局状态（录音状态、当前记录、设置）
├── components/    # 设计系统组件：Button/Card/Icon/AudioWave/SubtitleCard...
├── pages/         # Home / Record / Subtitles / Learn / History / Profile
└── types/         # TS 接口定义，与后端 schemas 对齐
```

---

## 4. 核心数据流

### 4.1 录音 → 转写 → 翻译 主链路

```
[用户点击开始录音]
        │
        ▼
AudioCaptureService.start(source=mic|system|both)
        │  · 采集线程以 16kHz/mono 读取音频帧
        │  · 每 30 秒切一个分段 WAV 文件（防长时间录音损坏）
        ▼
[音频帧队列] ──→ VAD 检测语音段 ──→ 累积到 5-8 秒
        │
        ▼
ASRService.transcribe chunk (faster-whisper int8)
        │  · 输出英文句子 + 起止时间戳 + 词级时间戳
        ▼
WebSocket 推送 segment → 前端双语字幕页实时显示
        │
        ▼
TranslationService.translate_segments (LLM 逐句)
        │  · 上下文窗口：前后各 2 句，保证多义词正确
        ▼
写回 SQLite（segments.translation_zh）
        │
        ▼
前端收到更新 → 中文翻译逐句浮现
```

### 4.2 后台运行机制

- 后端 FastAPI 作为**独立进程**运行（`python -m uvicorn app.main:app`），不依赖浏览器标签页存活；
- 录音状态机在后端维护，浏览器只是"遥控器"：关闭浏览器后录音仍在继续；
- 悬浮窗：一个独立的、永远置顶的轻量窗口（Tkinter 或浏览器 popup 模式），显示录音时长/暂停/停止按钮，与后端通过本地 HTTP 通信。

---

## 5. 目录结构（完整）

```
ListenAI/
├── ARCHITECTURE.md           # 本文档
├── README.md                 # 项目总览与快速开始
├── DATABASE.md               # 数据库设计（第七阶段细化）
├── API.md                    # API 接口说明（各阶段同步更新）
├── SETUP.md                  # 环境配置教程
├── TESTING.md                # 测试说明
├── .env.example              # 环境变量模板
├── backend/
│   ├── requirements.txt
│   ├── app/ (见 3.1)
│   ├── data/
│   │   ├── listenai.db       # SQLite 数据库（运行时生成）
│   │   └── audio/            # 分段音频文件（运行时生成）
│   └── tests/
├── frontend/
│   ├── package.json
│   ├── vite.config.ts
│   ├── tailwind.config.js
│   ├── tsconfig.json
│   ├── index.html
│   └── src/ (见 3.2)
└── scripts/
    ├── start_backend.bat     # 一键启动后端
    ├── start_frontend.bat    # 一键启动前端
    └── start.bat             # 一键启动全部
```

---

## 6. 数据库设计（概览，详见 DATABASE.md）

| 表 | 用途 | 关键字段 |
|---|---|---|
| `recordings` | 一次录音 = 一条学习记录 | id, title, source, started_at, duration_sec, audio_path, status, summary |
| `segments` | 逐句转写与翻译 | id, recording_id, seq, start_ms, end_ms, text_en, text_zh, speaker, is_favorite |
| `words` | 单词本 | id, word, phonetic, pos, meaning, context, recording_id, segment_id, frequency |
| `practices` | 生成的练习题 | id, recording_id, type, question, options_json, answer, explanation |
| `settings` | 用户配置 | key, value_json |

设计原则：音频不入库，只存相对路径；句子级粒度支撑"点击跳转音频位置"；`words` 保留上下文来源，便于复习。

---

## 7. API 接口规范（概览，详见 API.md）

| 方法 | 路径 | 用途 |
|---|---|---|
| POST | `/api/recording/start` | 开始录音（source: mic/system/both, title） |
| POST | `/api/recording/pause` | 暂停 |
| POST | `/api/recording/resume` | 继续 |
| POST | `/api/recording/stop` | 结束并触发完整转写 |
| GET | `/api/recording/status` | 当前录音状态与时长 |
| WS | `/ws/transcript` | 实时推送英文句子与时间戳 |
| GET | `/api/recordings` | 历史列表（分页/搜索/排序） |
| GET | `/api/recordings/{id}` | 单条详情（含 segments） |
| PATCH | `/api/recordings/{id}` | 重命名/收藏 |
| DELETE | `/api/recordings/{id}` | 删除（含音频文件） |
| POST | `/api/recordings/{id}/retranslate` | 重新翻译 |
| POST | `/api/transcript/{segment_id}/retry` | 重新转写某句 |
| GET | `/api/words` | 单词本 |
| POST | `/api/learning/analyze/{id}` | 生成生词/语法/总结 |
| POST | `/api/learning/practice/{id}` | 生成练习题 |
| GET | `/api/audio/{file}` | 音频流（支持 Range 请求，句子跳转播放） |
| GET/PUT | `/api/settings` | 配置读写 |

统一响应格式：`{ "code": 0, "data": ..., "message": "ok" }`，错误时 `code != 0` 且 HTTP 状态码对应。

---

## 8. 分阶段实施计划与验收标准

| 阶段 | 内容 | 验收方式 |
|---|---|---|
| 1 架构设计 | 本文档 + 目录骨架 + 技术验证探针 | 文档评审，探针跑通 |
| 2 UI 与交互 | 设计系统 + 6 页面 + 悬浮窗 + 响应式 | ✅ 已完成：Cinematic Editorial 风格，Playwright 截图 + 真实交互验证通过 |
| 3 录音 | 麦克风 + WASAPI 环回 + 分段 + 悬浮窗控制 | 实际录出 WAV，可播放，时长正确 |
| 4 ASR | faster-whisper + VAD + 时间戳 + 说话人(可选) | 真实音频转出英文句子，时间戳对得上 |
| 5 翻译 | LLM 适配器 + 逐句翻译 + 词典 | 英文逐句对应中文，保留原文 |
| 6 AI 学习 | 生词/语法/练习/总结 | 基于真实转写生成，非硬编码 |
| 7 历史管理 | SQLite CRUD + 搜索/导出/重译 | 数据落地，重启不丢 |
| 8 测试交付 | 全链路测试 + 文档 | 端到端跑通，文档齐全 |

每个阶段完成后先测试，确认可运行再进入下一阶段。

---

## 9. 风险与对策

| 风险 | 对策 | 第一阶段验证结果 |
|---|---|---|
| Python 3.13 与 faster-whisper/ctranslate2 兼容性 | 探针实测 | ✅ **已验证通过**：faster-whisper 1.2.1 + ctranslate2 4.9.1 在 Python 3.13.14 正常导入 |
| 部分 Windows 机器 WASAPI 环回不可用 | 立体声混音启用教程 + VB-CABLE 降级 | ✅ **本机已验证**：soundcard 识别到环回设备「扬声器 (Realtek(R) Audio)」且采集接口工作正常；另有「立体声混音 (Realtek HD Audio Stereo input)」设备可作备选 |
| CPU 转写慢 | 默认 small/int8 + VAD + 增量 | 待第四阶段实测 |
| 用户无 LLM API Key | 明确配置引导，ASR/录音离线可用 | 待第五阶段 |
| 密钥安全 | `.env` 不入库，只留占位符 | 已落实 |

## 10. 第一阶段技术验证结论（2026-11-30 实测）

| 验证项 | 结果 | 证据 |
|---|---|---|
| 开发环境 | ✅ | Python 3.13.14 / Node 22.23.4 / 无 NVIDIA GPU / 磁盘余 177G |
| 麦克风输入 | ✅ | 检测到 12 个输入设备，默认「麦克风阵列 (英特尔® 智音技术)」 |
| 系统音频环回 | ✅ | soundcard 检测到环回设备，采集 4800 帧成功（RMS=0 因当时无音频播放） |
| 立体声混音备选 | ✅ | 检测到 [18]「立体声混音 (Realtek HD Audio Stereo input)」 |
| faster-whisper 兼容性 | ✅ | 1.2.1 + ctranslate2 4.9.1 导入成功 |
| 数据库 ORM | ✅ | 建表、写入、关联查询、清理全流程通过 |

**结论：方案技术可行，无阻塞性风险，进入第二阶段。**

## 11. UI 设计系统（第二阶段，2026-11-30 更新）

用户提供了两张参考图与全新的视觉规范，**采用版本 2 的 Cinematic Editorial 风格**（冷色调电影感），取代最初的暖色方案。

### 11.1 设计语言

- **风格定位**：Cinematic Editorial / Luxury Minimalism / Atmospheric Interface / Modern Magazine Aesthetic
- **色彩**：背景 `#11151B`、深灰蓝 `#1C232D`、雾灰 `#87909B`、银白 `#C5CBD1`、纯白 `#F4F5F6`、蓝灰 `#596A7A`、强调 `#A9B9C8`
- **字体**：英文标题 Cormorant Garamond（衬线大标题、宽字距），正文 Inter；中文 Noto Serif SC / 思源黑体
- **视觉技法**：纯 CSS 实现径向光晕、水平光线拖影、SVG 噪点颗粒、慢速缩放——**不依赖外部图片，零额外资源消耗**
- **组件**：半透明玻璃面板、细发丝线分隔、2px 微圆角、克制悬停、银灰线性图标
- **动画**：文字渐进出现（fade-up）、呼吸录音点、波形动态、全部控制在 0.3–0.7s

### 11.2 页面清单（均已实现）

| 页面 | 路径 | 设计要点 |
|---|---|---|
| 首页 | `/` | 全屏电影海报大标题 LISTENAI / THE ART OF LISTENING，杂志四栏功能，最近听力分栏 |
| 录音页 | `/record` | 中央大计时器、优雅银白波形、录音状态呼吸点、三种音源选择、实时字幕 |
| 双语字幕 | `/transcript/:id` | 杂志式逐句排版、英文大字+中文小字、点击单词查释义、AI 解析侧栏、逐句播放/收藏/复制 |
| AI 学习 | `/learn` | 01–06 大编号目录网格、生词本、练习题、AI 总结 |
| 历史档案 | `/history` | 目录式列表、发丝线分隔、搜索/删除/重新翻译 |
| 我的 | `/profile` | 系统状态、主题/字号/双语偏好、单词本统计 |

### 11.3 诚实的边界

- **悬浮控制条**是 Web 页面内的悬浮组件，非操作系统级置顶窗口。真正后台录音由本地 Python 服务进程保证（关浏览器继续录音）。系统级置顶悬浮窗需打包为 Electron/Tauri 桌面壳，属后续可选工作。
- **背景视觉**用 CSS/SVG 程序化生成电影感氛围，未使用参考图中的人物摄影（避免照搬版权素材）；如需真实摄影背景，可后续替换。
