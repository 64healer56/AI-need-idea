# ListenAI 安装说明

> 适用于收到源码包的 Windows 10/11 用户。首次使用需要联网下载 Python 依赖和 Whisper 模型。



---

## 一、准备

1. 安装 **Python 3.10+**，安装时勾选 `Add Python to PATH`。
2. 把压缩包解压到任意目录，例如 `D:\ListenAI`。路径里尽量别有空格。
3. **不需要安装 Node.js**：压缩包里已经包含构建好的前端 `frontend/dist`。只有你自己修改前端代码时才需要 Node.js 18+。

---

## 二、安装后端

打开命令提示符，进入解压目录下的 `backend`：

```bat
cd /d D:\ListenAI\backend
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt -i https://pypi.tuna.tsinghua.edu.cn/simple
copy .env.example .env
```

`.env` 可以不改：录音和英文转写不需要任何 API Key。

需要中文翻译、AI 解析、习题时，有两种配置方式：

- **推荐**：网页登录后，进入「个人资料 → LLM 配置」，填自己的 API Key。每个账号独立，互不干扰。
- 或者在 `.env` 里填全局 Key，作为没有配置个人 Key 时的回退。

Whisper 模型首次运行时自动下载，项目已配置国内镜像，无需额外操作。

---

## 三、启动

双击 `scripts\start_backend.bat`，或手动执行：

```bat
cd /d D:\ListenAI\backend
.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

然后浏览器打开：

```
http://127.0.0.1:8000/register
```

注册自己的账号即可使用。

---

## 四、能做什么

- **实时录电脑系统声音**：Windows WASAPI 环回，无需开启「立体声混音」，戴耳机也能录到声音。
- **导入音频转写**：在网页上点「导入音频」，上传 mp3/wav/m4a 等文件，自动生成英文转写、中文翻译和双语字幕。
- **手机麦克风录音**：首页和录音页的「手机麦克风录音」按钮可直接录手机麦克风声音，转成 WAV 上传转写。需要 HTTPS 链接和麦克风权限；录的是麦克风声音，不是手机里播放的系统声音。
- **逐句播放 / 全文播放 / 循环播放**：字幕页可反复听，历史录音长期保存。
- **AI 学习**：书本中心、章节进度、AI 拆解、习题练习。
- **查词离线优先**：默认先查内置 ECDICT 精简词库（约 2.36 万词族），不消耗 API；查不到或点「AI 深度解析」时再调用 LLM，支持单词/短语/固定搭配/习语及上下文解释。
- **多用户隔离**：每个账号的录音、字幕、书本、单词本、LLM 配置都互相独立。
- **反馈导出**：在「我的 → 反馈导出」写意见并生成 Markdown 文件，可附带学习统计（仅数量），不含音频、字幕原文和 API Key。
- **全新数据库**：源码包不带任何历史数据，首次注册后就是干净的空库。

音频设备探测（可选）：

```bat
cd /d D:\ListenAI\backend
.venv\Scripts\python.exe tests\probe_audio_devices.py
```

---

## 五、常见问题

**端口 8000 被占用**：关掉旧的 uvicorn 进程，或把启动命令里的 `--port 8000` 改成 `--port 8001`，同时把前端 `.env` 中的 `VITE_API_BASE` 改成对应端口。

**转写慢**：在转写页选择 `fast` 档位（tiny/beam1），速度约为 `precise` 档的 8 倍。

**翻译或习题为空**：检查该账号的 LLM Key 是否有效；只看转写不需要 Key。

**手机访问**：手机和电脑连同一个 WiFi，运行 `scripts\start_for_phone.bat`，按屏幕显示的局域网地址访问。不同地点访问需要 Tailscale 或公网部署。

**戴耳机录不到声音**：重新运行音频设备探测脚本；已修复同名 loopback 设备选择逻辑。
