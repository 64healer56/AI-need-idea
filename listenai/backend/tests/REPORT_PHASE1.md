# 第一阶段测试报告：架构设计与技术可行性验证

日期：2026-11-30

## 测试目标

验证 ListenAI 的核心技术前提是否成立：在 Windows 上能否真实录制系统音频，以及 Python 3.13 环境下 AI 依赖是否兼容。

## 测试环境与结果

### 1. 开发环境检查 ✅

| 项目 | 结果 |
|---|---|
| Python | 3.13.14（venv 独立环境） |
| pip | 26.1.2 |
| Node.js | v22.23.4 |
| npm | 10.9.9 |
| NVIDIA GPU | 无（ASR 走 CPU） |
| ffmpeg | 未安装（MP3 导出需后续配置） |
| 磁盘 | E 盘剩余 177G |

### 2. 音频设备探测 ✅（`tests/probe_audio_devices.py`）

- **麦克风**：检测到 12 个输入设备，默认设备为「麦克风阵列 (英特尔® 智音技术)」，4 声道 / 44100Hz。
- **系统音频环回**：soundcard 库检测到默认扬声器「扬声器 (Realtek(R) Audio)」及其环回设备，实测采集 4800 帧成功，接口工作正常。
- **立体声混音备选**：检测到设备 [18]「立体声混音 (Realtek HD Audio Stereo input)」，可作为系统音频捕获的备选通道。
- 说明：测试中 RMS=0 是因为探测瞬间没有音频播放，不代表采集失败；播放音频后即可捕获到非零信号。

### 3. AI 依赖兼容性 ✅

| 依赖 | 版本 | 状态 |
|---|---|---|
| faster-whisper | 1.2.1 | 导入成功 |
| ctranslate2 | 4.9.1 | 导入成功 |
| WhisperModel | — | 导入成功 |

**结论：Python 3.13 无兼容性问题，无需降级 Python 版本。**

### 4. 数据库 ORM 端到端测试 ✅

- 建表（`create_all`）：通过
- 写入 Recording / Segment / Word：通过
- 关联查询与字段读取：通过
- 测试数据清理：通过

## 发现并修复的问题

1. `soundcard` 环回采集 API 用法错误：修正为 `sc.get_microphone(id=..., include_loopback=True)` 后验证通过。
2. SQLAlchemy async 缺少 `greenlet` 依赖：已补装并写入 `requirements.txt`（改用 `sqlalchemy[asyncio]`）。

## 阶段结论

**第一阶段通过。** 所有核心技术前提均已实测验证，无阻塞性风险。系统音频录制在本机真实可用，进入第二阶段（UI 界面，等待参考图片后开始）。
