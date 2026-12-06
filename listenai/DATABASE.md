# ListenAI 数据库设计

> 数据库：SQLite（SQLAlchemy 2.0 async + aiosqlite）
> 位置：`backend/data/listenai.db`
> 音频文件不入库，仅存相对/绝对路径于 `audio_path` 字段，实体文件在 `backend/data/audio/`。

---

## 表结构

### recordings —— 录音记录（一次录音 = 一条学习记录）

| 字段 | 类型 | 说明 |
|---|---|---|
| id | INTEGER PK | 主键 |
| title | VARCHAR(200) | 录音名称 |
| source | VARCHAR(20) | 音源：mic / system / both |
| status | VARCHAR(20) | recording / paused / processing / completed / failed |
| started_at | DATETIME | 开始时间 |
| ended_at | DATETIME | 结束时间 |
| duration_ms | INTEGER | 时长（毫秒） |
| audio_path | VARCHAR(500) | 音频文件路径 |
| audio_format | VARCHAR(10) | wav / mp3 |
| segment_count | INTEGER | 句子数量 |
| summary | TEXT | AI 学习总结 |
| translation_status | VARCHAR(20) | pending / done / failed |
| created_at / updated_at | DATETIME | 时间戳 |

### segments —— 逐句转写与翻译

| 字段 | 类型 | 说明 |
|---|---|---|
| id | INTEGER PK | 主键 |
| recording_id | INTEGER FK | → recordings.id（级联删除） |
| seq | INTEGER | 句子序号 |
| start_ms / end_ms | INTEGER | 时间戳（毫秒），用于音频跳转 |
| text_en | TEXT | 英文原文（保留原样） |
| text_zh | TEXT | 中文翻译 |
| speaker | VARCHAR(30) | 说话人标签（可选） |
| is_favorite | BOOLEAN | 是否收藏 |
| words_json | TEXT | 词级时间戳 JSON |
| created_at | DATETIME | 时间戳 |

索引：`(recording_id, seq)`

### words —— 单词本

| 字段 | 类型 | 说明 |
|---|---|---|
| id | INTEGER PK | 主键 |
| word | VARCHAR(100) | 单词 |
| phonetic | VARCHAR(100) | 音标 |
| pos | VARCHAR(50) | 词性 |
| meaning | TEXT | 中文释义 |
| example | TEXT | 例句 |
| context | TEXT | 来源上下文（原句） |
| frequency | INTEGER | 出现频率 |
| recording_id | INTEGER FK | 来源录音 |
| segment_id | INTEGER | 来源句子 |
| mastered | BOOLEAN | 是否已掌握 |

索引：`word`

### practices —— 练习题

| 字段 | 类型 | 说明 |
|---|---|---|
| id | INTEGER PK | 主键 |
| recording_id | INTEGER FK | → recordings.id |
| type | VARCHAR(20) | choice / blank / dictation |
| question | TEXT | 题目 |
| options_json | TEXT | 选项 JSON |
| answer | TEXT | 答案 |
| explanation | TEXT | 解析 |
| segment_id | INTEGER | 关联句子 |

### settings —— 用户配置

| 字段 | 类型 | 说明 |
|---|---|---|
| key | VARCHAR(100) PK | 配置键 |
| value_json | TEXT | JSON 值 |

---

## 关系图

```
recordings 1───N segments   （逐句转写）
     │
     ├───N words            （生词本）
     │
     └───N practices        （练习题）
```

级联规则：删除 recording 时，关联的 segments / words / practices 一并删除，音频文件由 API 层删除。
