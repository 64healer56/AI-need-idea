# ListenAI API 接口说明

> 基础地址：`http://127.0.0.1:8000`
> 统一响应格式：`{ "code": 0, "data": ..., "message": "ok" }`
> `code` 非 0 表示业务错误；HTTP 状态码 4xx/5xx 表示请求或系统错误。

---

## 用户账号（多用户）

除 `/api/health` 和 `/api/auth/register|login` 外，所有接口都需要在 Header 携带：
`Authorization: Bearer <token>`（`<audio src>` 与 WebSocket 可用 `?token=` 替代）。未登录返回 401。

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/api/auth/register` | 注册 `{username,password,display_name?}`，返回 `{token,user}`；首个账号接管旧数据 |
| POST | `/api/auth/login` | 登录 `{username,password}`，返回 `{token,user}` |
| GET | `/api/auth/me` | 当前用户信息 |
| PATCH | `/api/auth/llm` | 保存该用户自己的 LLM 配置 `{llm_base_url?,llm_api_key?,llm_model?}`；Key 填 `****` 表示不修改 |

所有录音/书本/单词/练习/设置接口均按 `owner_id` 隔离，访问他人数据返回 404。

---

## 录音控制

### POST `/api/recording/start`
开始录音。创建数据库记录并启动后台采集线程。

```json
请求体: { "title": "我的听力", "source": "system" }
// source: mic(麦克风) / system(系统音频WASAPI环回) / both(混合)

响应: {
  "code": 0,
  "data": {
    "recording_id": 1,
    "status": { "state": "recording", "duration_ms": 0, "level": 0.0, "source": "system", "recording_id": 1 }
  }
}
```

### POST `/api/recording/pause` / `/api/recording/resume`
暂停 / 继续录音。响应 `data` 为当前状态对象。

### POST `/api/recording/stop`
结束录音。**立即返回**，ASR 转写与翻译在后台异步执行。

```json
响应: { "code": 0, "data": { "recording_id": 1, "duration_ms": 4500, "audio_path": ".../recording_1.wav" }, "message": "录音已结束，正在后台转写与翻译" }
```

### GET `/api/recording/status`
获取当前录音状态（供悬浮窗/前端轮询）。

```json
{ "state": "recording", "duration_ms": 4500, "level": 0.15, "source": "system", "recording_id": 1 }
```
`state`: idle / recording / paused / processing

### WebSocket `/ws/transcript`
实时转写推送。连接后接收 JSON 消息：

```json
{ "type": "segments", "segments": [ { "seq": 0, "start_ms": 500, "end_ms": 2400, "text_en": "And so my fellow Americans" } ] }
{ "type": "processing_done", "recording_id": 1 }
```

---

## 音频导入

### POST `/api/import/audio`
上传已有音频文件，走与录音相同的后台转写+翻译流程。`multipart/form-data`：

| 字段 | 类型 | 说明 |
|---|---|---|
| `file` | File | 必填，音频文件 |
| `title` | str | 可选，学习记录标题，默认用文件名 |

支持格式：WAV / FLAC / OGG / MP3 / AIFF（实际可解码性由本机 libsndfile 决定，后端会用 soundfile 实际探测，不支持的格式明确报错）。单文件上限 500MB。M4A/AAC 需先转 MP3/WAV。

```json
{
  "code": 0,
  "data": { "recording_id": 3, "duration_ms": 11000, "sample_rate": 44100, "channels": 2, "title": "JFK 演讲（导入测试）" },
  "message": "音频已导入，正在后台转写"
}
```

拿到 `recording_id` 后跳转到字幕页，通过 `GET /api/recordings/{id}` 轮询状态（processing → completed）。导入的记录 `source` 为 `file`，其余字段与实时录音完全一致。

---

## 历史记录

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/recordings?q=&skip=&limit=` | 列表，支持标题搜索 |
| GET | `/api/recordings/{id}` | 详情（含 `segments` 数组） |
| PATCH | `/api/recordings/{id}` | 重命名 `{ "title": "..." }` |
| DELETE | `/api/recordings/{id}` | 删除（含音频文件与关联数据） |
| GET | `/api/recordings/{id}/audio` | 音频流（WAV，浏览器可播放） |
| PATCH | `/api/recordings/{id}/segments/{segId}` | 编辑句子/收藏 `?text_zh=&is_favorite=true` |
| POST | `/api/recordings/{id}/retranslate` | 重新翻译整条 |

---

## AI 学习

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/api/learning/analyze/{id}` | 生成生词本+语法分析+AI总结（基于真实转写） |
| POST | `/api/learning/grammar/{id}` | 长难句结构与口语表达拆解（基于真实转写，需 LLM） |
| POST | `/api/learning/practice/{id}` | 生成练习题（需 LLM） |
| GET | `/api/learning/practices/{id}` | 获取练习题列表 |
| GET | `/api/words?mastered=` | 单词本列表 |
| PATCH | `/api/words/{id}` | 更新掌握状态/释义 |
| POST | `/api/words/explain?term=&context=` | 查询单词 / 短语 / 固定搭配 / 习语；`term` 为通用参数，`word` 兼容旧客户端。返回 type/phonetic/pos/meaning/literal/usage/structure/example/collocations；需 LLM |

---

## 书本学习（以书本原文为依据，含完成度进度）

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/books` | 书本列表（含 `progress` 完成度百分比） |
| POST | `/api/books` | 添加书本 `{ title, author?, description?, chapters: [{title, content}] }` |
| GET | `/api/books/{id}` | 书本详情（章节 + 分析结果 + 习题） |
| DELETE | `/api/books/{id}` | 删除书本及章节习题 |
| POST | `/api/books/{id}/chapters` | 追加章节 `{ chapters: [{title, content}] }` |
| PATCH | `/api/books/{id}/chapters/{cid}` | 编辑章节（改正文会清空旧分析） |
| DELETE | `/api/books/{id}/chapters/{cid}` | 删除章节 |
| POST | `/api/books/{id}/chapters/{cid}/analyze` | AI 拆解长难句/语法/口语表达（需 LLM，持久保存） |
| POST | `/api/books/{id}/chapters/{cid}/practice` | 基于本节原文生成习题（需 LLM） |
| GET | `/api/books/{id}/practices?chapter_id=` | 习题列表 |
| POST | `/api/books/{id}/practices/{pid}/answer` | 提交答案 `{ answer }`，本地判定对错 |
| POST | `/api/books/{id}/chapters/{cid}/complete` | 切换章节完成状态，更新进度条 |

书本 AI 功能严格以章节原文为依据，不编造原文没有的内容；未配置 LLM 时本地能力（添加、进度、答题判定）仍可用。

---

## 设置

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/settings` | 全部设置 + `system_info`（LLM 是否可用、模型档位） |
| PUT | `/api/settings` | 更新 `{ "key": "theme", "value": "dark" }` |

`system_info.llm_available` 为 `false` 时，翻译与 AI 学习接口会返回明确的错误提示，不会伪造结果。

---

## 系统

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/health` | 健康检查 `{ "status": "ok" }` |
| GET | `/docs` | FastAPI 自动生成的 Swagger 文档（可在线调试所有接口） |
