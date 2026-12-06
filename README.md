# AI-need-idea

我的 AI 灵感与实验项目集合。

## ListenAI 智能英语听力助手

完整源码位于 [`listenai/`](listenai/) 目录。

Windows 桌面优先的英语听力学习工具，核心功能：

- 系统音频环录（戴耳机也能录），本地 Whisper 转写，不花 API 费用
- 中英双语字幕、逐句播放、单句循环、全文回放
- 查词/短语/习语：内置 ECDICT 离线词典优先，不花钱；需要语境解析时才用 AI
- 书本中心、章节进度、AI 出题与习题练习
- 多用户注册登录，数据隔离，每人填自己的 LLM Key
- 手机可上传音频转写或用麦克风录音

**安装与使用**：见 [`listenai/SETUP.md`](listenai/SETUP.md) 和 [`listenai/HOWTO.md`](listenai/HOWTO.md)
**电脑版说明书**：见 listenai 目录下的文档

> 只做英文转写完全不需要 API Key；中文翻译和 AI 功能才需要自己填写。
