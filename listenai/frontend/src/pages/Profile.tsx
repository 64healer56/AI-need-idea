/** 个人中心 —— 设置与系统状态 */
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Check, AlertCircle, LogOut, Save, Download } from 'lucide-react'
import { listenAPI, clearToken } from '../api/client'
import { useStore } from '../store/useStore'
import type { Word, Settings, UserInfo, FeedbackStats } from '../types'

export default function Profile() {
  const navigate = useNavigate()
  const { updateSetting } = useStore()
  const [words, setWords] = useState<Word[]>([])
  const [localSettings, setLocalSettings] = useState<Settings>({})
  const [health, setHealth] = useState(false)
  const [user, setUser] = useState<UserInfo | null>(null)
  const [llmUrl, setLlmUrl] = useState('')
  const [llmKey, setLlmKey] = useState('')
  const [llmModel, setLlmModel] = useState('')
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState('')
  const [feedbackText, setFeedbackText] = useState('')
  const [feedbackRating, setFeedbackRating] = useState(5)
  const [includeStats, setIncludeStats] = useState(true)
  const [exporting, setExporting] = useState(false)
  const [feedbackNotice, setFeedbackNotice] = useState('')

  useEffect(() => {
    listenAPI.listWords().then(setWords).catch(() => {})
    listenAPI.getSettings().then((s) => { setLocalSettings(s); useStore.getState().loadSettings() }).catch(() => {})
    listenAPI.health().then(() => setHealth(true)).catch(() => {})
    listenAPI.me().then((u) => {
      setUser(u)
      setLlmUrl(u.llm_base_url || '')
      setLlmModel(u.llm_model || '')
      setLlmKey(u.llm_configured ? '****' : '')
    }).catch(() => {})
  }, [])

  const saveLLM = async () => {
    setSaving(true)
    setNotice('')
    try {
      const u = await listenAPI.updateLLM({
        llm_base_url: llmUrl,
        llm_api_key: llmKey,
        llm_model: llmModel,
      })
      setUser(u)
      setNotice('已保存。翻译、查词与 AI 学习现在会用你自己的 Key。')
      const s = await listenAPI.getSettings()
      setLocalSettings(s)
      useStore.getState().loadSettings()
    } catch (e) {
      setNotice(e instanceof Error ? e.message : '保存失败')
    } finally {
      setSaving(false)
    }
  }

  const exportFeedback = async () => {
    if (!feedbackText.trim()) {
      setFeedbackNotice('请先写几句使用感受或建议。')
      return
    }
    setExporting(true)
    setFeedbackNotice('')
    let stats: FeedbackStats | null = null
    if (includeStats) {
      try {
        stats = await listenAPI.feedbackStats()
      } catch {
        setFeedbackNotice('学习统计获取失败，已为你导出文字反馈。')
      }
    }
    const now = new Date()
    const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}_${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`
    const lines = [
      '# ListenAI 使用反馈',
      '',
      `- 时间：${now.toLocaleString('zh-CN')}`,
      `- 账号：${user?.display_name || user?.username || '未登录'}`,
      `- 版本：V1.0`,
      `- 总体评分：${feedbackRating}/5`,
      '',
      '## 使用感受 / 建议',
      '',
      feedbackText.trim(),
      '',
    ]
    if (stats) {
      lines.push(
        '## 使用统计（仅数量，不含音频、字幕原文或 API Key）',
        '',
        `- 转写次数：${stats.recordings}（完成 ${stats.completed_recordings}）`,
        `- 累计音频时长：${stats.audio_minutes} 分钟`,
        `- 字幕句数：${stats.segments}（收藏 ${stats.favorite_segments}）`,
        `- 生词本：${stats.words} 个（已掌握 ${stats.mastered_words}）`,
        `- 听力练习题：${stats.practices} 道`,
        `- 书本：${stats.books} 本，章节 ${stats.chapters}（完成 ${stats.completed_chapters}）`,
        `- 书本习题：${stats.book_practices} 道（答对 ${stats.correct_book_practices}）`,
        `- AI 服务：${stats.llm_configured ? `已配置（${stats.llm_model || '自定义模型'}）` : '未配置'}`,
        '',
      )
    }
    lines.push(
      '---',
      '说明：本文件只包含你的意见和聚合数量，不包含任何音频、字幕原文、上下文或密钥。',
    )
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `listenai_feedback_${(user?.username || 'user').replace(/[^\w\u4e00-\u9fa5-]/g, '_')}_${stamp}.md`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
    setExporting(false)
    if (!feedbackNotice) setFeedbackNotice('反馈文件已生成并下载，把它发给对方即可。')
  }

  const logout = () => {
    clearToken()
    navigate('/login', { replace: true })
  }

  const change = (key: string, value: unknown) => {
    setLocalSettings((s) => ({ ...s, [key]: value }))
    updateSetting(key, value)
    if (key === 'theme') document.documentElement.setAttribute('data-theme', String(value))
  }

  const sys = localSettings.system_info

  return (
    <div className="px-6 md:px-16 pb-20 fade-in">
      <div className="max-w-4xl mx-auto">
        {/* 标题 */}
        <div className="py-12 md:py-16 border-b" style={{ borderColor: 'var(--hairline)' }}>
          <div className="eyebrow mb-4">PREFERENCES & STATUS</div>
          <h1 className="display-title text-4xl md:text-6xl" style={{ color: 'var(--white)' }}>我的</h1>
        </div>

        {/* 系统状态 */}
        <section className="py-12 border-b" style={{ borderColor: 'var(--hairline)' }}>
          <div className="eyebrow mb-8">SYSTEM STATUS</div>
          <div className="space-y-px" style={{ background: 'var(--hairline)' }}>
            {[
              { label: '后端服务', en: 'BACKEND SERVICE', value: health ? 'ONLINE' : 'OFFLINE', ok: health },
              { label: '语音识别', en: 'SPEECH RECOGNITION', value: `LOCAL · ${sys?.whisper_model || '—'}`, ok: true },
              { label: '翻译服务', en: 'TRANSLATION ENGINE', value: sys?.llm_available ? (sys.llm_model || 'LLM READY') : 'NOT CONFIGURED', ok: !!sys?.llm_available },
              { label: '运行平台', en: 'PLATFORM', value: (sys?.platform || 'windows').toUpperCase(), ok: true },
            ].map((row) => (
              <div key={row.en} className="flex items-center justify-between py-5 px-5" style={{ background: 'var(--bg-base)' }}>
                <div>
                  <div className="text-sm" style={{ color: 'var(--white)' }}>{row.label}</div>
                  <div className="text-[9px] tracking-[0.18em] mt-1" style={{ color: 'var(--text-muted)' }}>{row.en}</div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-[10px] tracking-[0.12em]" style={{ color: row.ok ? 'var(--accent)' : 'var(--text-muted)' }}>{row.value}</span>
                  {row.ok ? <Check size={14} style={{ color: 'var(--accent)' }} /> : <AlertCircle size={14} style={{ color: 'var(--text-muted)' }} />}
                </div>
              </div>
            ))}
          </div>
          <p className="mt-5 text-[11px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
            {sys?.llm_source === 'user' && '当前使用你自己的 AI 服务配置。'}
            {sys?.llm_source === 'global' && '当前使用后端全局 AI 配置（可在下方填自己的覆盖）。'}
            {(!sys || sys.llm_source === 'none') && '翻译与 AI 学习尚未配置。可在下方填自己的 Key；录音与英文转写不受影响，仍可离线使用。'}
          </p>
        </section>

        {/* 账号 */}
        <section className="py-12 border-b" style={{ borderColor: 'var(--hairline)' }}>
          <div className="eyebrow mb-8">ACCOUNT</div>
          <div className="flex items-center justify-between py-5 px-5" style={{ background: 'var(--bg-base)' }}>
            <div>
              <div className="text-sm" style={{ color: 'var(--white)' }}>{user?.display_name || '...'}</div>
              <div className="text-[10px] tracking-[0.12em] mt-1" style={{ color: 'var(--text-muted)' }}>@{user?.username || '—'}</div>
            </div>
            <button onClick={logout} className="flex items-center gap-2 text-[10px] tracking-[0.15em] hover:text-white transition-colors"
              style={{ color: 'var(--text-secondary)' }}>
              <LogOut size={14} /> 退出登录
            </button>
          </div>
          <p className="mt-4 text-[11px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
            你的录音、书本、生词本只对你可见；其他账号看不到，也不会共用对方的 AI Key。
          </p>
        </section>

        {/* 个人 AI 服务配置 */}
        <section className="py-12 border-b" style={{ borderColor: 'var(--hairline)' }}>
          <div className="eyebrow mb-3">AI SERVICE · 你自己的 API Key</div>
          <p className="text-[11px] leading-relaxed mb-8" style={{ color: 'var(--text-muted)' }}>
            留空则使用后端全局配置；填了就只用自己的 Key（仅存在本机数据库，不会显示给其他用户）。
          </p>
          <div className="space-y-5">
            {[
              { label: 'API 地址', value: llmUrl, set: setLlmUrl, ph: 'https://api.deepseek.com/v1' },
              { label: 'API Key', value: llmKey, set: setLlmKey, ph: user?.llm_configured ? '已配置（**** 表示不改）' : 'sk-...' },
              { label: '模型', value: llmModel, set: setLlmModel, ph: 'deepseek-chat' },
            ].map((f) => (
              <label key={f.label} className="block">
                <span className="eyebrow mb-2 block" style={{ color: 'var(--text-muted)' }}>{f.label}</span>
                <input value={f.value} onChange={(e) => f.set(e.target.value)} placeholder={f.ph}
                  className="w-full bg-transparent border-b py-2 text-sm outline-none" style={{ borderColor: 'var(--hairline)', color: 'var(--white)' }} />
              </label>
            ))}
          </div>
          <button onClick={saveLLM} disabled={saving}
            className="mt-8 flex items-center gap-2 text-[10px] tracking-[0.15em] px-5 py-2.5 disabled:opacity-50"
            style={{ background: 'var(--accent)', color: 'var(--bg-base)' }}>
            {saving ? <Check size={14} /> : <Save size={14} />} {saving ? '保存中…' : '保存 AI 配置'}
          </button>
          {notice && <p className="mt-4 text-[11px] leading-relaxed" style={{ color: 'var(--accent)' }}>{notice}</p>}
        </section>

        {/* 反馈导出 */}
        <section className="py-12 border-b" style={{ borderColor: 'var(--hairline)' }}>
          <div className="eyebrow mb-3">FEEDBACK · 导出给开发者</div>
          <p className="text-[11px] leading-relaxed mb-8" style={{ color: 'var(--text-muted)' }}>
            写下你的使用感受，点“导出反馈文件”生成 Markdown。文件只含意见和学习数量，不含音频、字幕原文或 API Key。
          </p>
          <div className="space-y-5">
            <div>
              <span className="eyebrow mb-2 block" style={{ color: 'var(--text-muted)' }}>总体评分</span>
              <div className="flex gap-2">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button key={n} onClick={() => setFeedbackRating(n)}
                    className="w-10 h-10 border text-sm transition-colors"
                    style={{
                      borderColor: n <= feedbackRating ? 'var(--accent)' : 'var(--hairline)',
                      background: n <= feedbackRating ? 'var(--glass-light)' : 'transparent',
                      color: n <= feedbackRating ? 'var(--accent)' : 'var(--text-muted)',
                    }}>
                    {n}
                  </button>
                ))}
              </div>
            </div>
            <label className="block">
              <span className="eyebrow mb-2 block" style={{ color: 'var(--text-muted)' }}>使用感受 / 建议</span>
              <textarea value={feedbackText} onChange={(e) => setFeedbackText(e.target.value)} rows={5}
                placeholder="例如：转写速度如何？字幕翻译准不准？书本习题有用吗？还希望加什么功能？"
                className="w-full bg-transparent border p-4 text-sm outline-none resize-y"
                style={{ borderColor: 'var(--hairline)', color: 'var(--white)' }} />
            </label>
            <label className="flex items-center gap-3 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
              <input type="checkbox" checked={includeStats} onChange={(e) => setIncludeStats(e.target.checked)}
                style={{ accentColor: 'var(--accent)' }} />
              附带学习统计（仅数量，便于对方了解使用情况）
            </label>
          </div>
          <button onClick={exportFeedback} disabled={exporting}
            className="mt-8 flex items-center gap-2 text-[10px] tracking-[0.15em] px-5 py-2.5 disabled:opacity-50"
            style={{ background: 'var(--accent)', color: 'var(--bg-base)' }}>
            <Download size={14} /> {exporting ? '生成中…' : '导出反馈文件'}
          </button>
          {feedbackNotice && <p className="mt-4 text-[11px] leading-relaxed" style={{ color: 'var(--accent)' }}>{feedbackNotice}</p>}
        </section>

        {/* 偏好设置 */}
        <section className="py-12 border-b" style={{ borderColor: 'var(--hairline)' }}>
          <div className="eyebrow mb-8">PREFERENCES</div>
          <div className="space-y-6">
            <div>
              <div className="mb-5">
                <div className="text-sm" style={{ color: 'var(--white)' }}>视觉主题</div>
                <div className="text-[10px] tracking-wider mt-1" style={{ color: 'var(--text-muted)' }}>APPEARANCE · 两套设计语言</div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {[
                  { key: 'cinematic', en: 'CINEMATIC', zh: '冷色电影', desc: '深灰蓝 · 银白 · 雾光拖影，沉浸式杂志氛围', swatch: ['#11151B', '#596A7A', '#A9B9C8'] },
                  { key: 'warm', en: 'WARM ORIENTAL', zh: '暖色东方', desc: '暖白 · 米色 · 陶土棕，温柔治愈的极简质感', swatch: ['#F7F3EE', '#E9D3BE', '#A66B43'] },
                ].map((t) => {
                  const active = (localSettings.theme || 'cinematic') === t.key
                  return (
                    <button key={t.key} onClick={() => change('theme', t.key)}
                      className="text-left p-5 border transition-all hover:-translate-y-0.5"
                      style={{
                        borderColor: active ? 'var(--accent)' : 'var(--hairline)',
                        background: active ? 'var(--glass-light)' : 'transparent',
                      }}>
                      <div className="flex gap-1.5 mb-4">
                        {t.swatch.map((c) => (
                          <span key={c} className="w-7 h-7 rounded-sm border" style={{ background: c, borderColor: 'var(--hairline)' }} />
                        ))}
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] tracking-[0.18em]" style={{ color: active ? 'var(--accent)' : 'var(--text-secondary)' }}>{t.en}</span>
                        {active && <Check size={14} style={{ color: 'var(--accent)' }} />}
                      </div>
                      <div className="text-sm mt-1.5" style={{ color: 'var(--white)' }}>{t.zh}</div>
                      <div className="text-[11px] mt-2 leading-relaxed" style={{ color: 'var(--text-muted)' }}>{t.desc}</div>
                    </button>
                  )
                })}
              </div>
            </div>

            <div>
              <div className="mb-5">
                <div className="text-sm" style={{ color: 'var(--white)' }}>转写速度</div>
                <div className="text-[10px] tracking-wider mt-1" style={{ color: 'var(--text-muted)' }}>
                  ASR PRESET · 新任务生效，已转写内容不受影响
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {[
                  { key: 'fast', name: '极速', desc: 'tiny 模型 · 单 beam · 无词级时间戳', hint: '约快 8-12 倍，推荐长音频' },
                  { key: 'balanced', name: '均衡', desc: 'base 模型 · 单 beam · 句子级时间戳', hint: '速度与准确率折中' },
                  { key: 'precise', name: '精准', desc: 'small 模型 · beam 5 · 词级时间戳', hint: '最慢，适合短音频精听' },
                ].map((p) => {
                  const active = (localSettings.asr_preset || 'fast') === p.key
                  return (
                    <button key={p.key} onClick={() => change('asr_preset', p.key)}
                      className="text-left p-5 border transition-colors"
                      style={{
                        borderColor: active ? 'var(--accent)' : 'var(--hairline)',
                        background: active ? 'var(--glass-light)' : 'transparent',
                      }}>
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-[11px] tracking-[0.18em]"
                          style={{ color: active ? 'var(--accent)' : 'var(--text-secondary)' }}>
                          {p.key.toUpperCase()}
                        </span>
                        {active && <Check size={14} style={{ color: 'var(--accent)' }} />}
                      </div>
                      <div className="text-sm" style={{ color: 'var(--white)' }}>{p.name}</div>
                      <div className="text-[10px] mt-2 leading-relaxed" style={{ color: 'var(--text-muted)' }}>{p.desc}</div>
                      <div className="text-[10px] mt-2 leading-relaxed" style={{ color: 'var(--text-secondary)' }}>{p.hint}</div>
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="flex items-center justify-between">
              <div>
                <div className="text-sm" style={{ color: 'var(--white)' }}>字幕字号</div>
                <div className="text-[10px] tracking-wider mt-1" style={{ color: 'var(--text-muted)' }}>READING SIZE</div>
              </div>
              <div className="flex items-center gap-3">
                <input type="range" min="14" max="28" value={Number(localSettings.font_size) || 16}
                  onChange={(e) => change('font_size', Number(e.target.value))}
                  className="w-32 accent-current" style={{ accentColor: 'var(--accent)' }} />
                <span className="font-display text-xl w-8" style={{ color: 'var(--silver)' }}>{localSettings.font_size || 16}</span>
              </div>
            </div>

            <div className="flex items-center justify-between">
              <div>
                <div className="text-sm" style={{ color: 'var(--white)' }}>双语显示</div>
                <div className="text-[10px] tracking-wider mt-1" style={{ color: 'var(--text-muted)' }}>BILINGUAL SUBTITLES</div>
              </div>
              <button onClick={() => change('subtitle_mode', localSettings.subtitle_mode === 'en_only' ? 'bilingual' : 'en_only')}
                className="px-5 py-2 border text-[10px] tracking-[0.15em] transition-colors"
                style={{ borderColor: 'var(--hairline-strong)', color: 'var(--silver)' }}>
                {localSettings.subtitle_mode === 'en_only' ? 'EN ONLY' : 'BILINGUAL'}
              </button>
            </div>
          </div>
        </section>

        {/* 单词本统计 */}
        <section className="py-12">
          <div className="eyebrow mb-8">VOCABULARY COLLECTION</div>
          <div className="grid grid-cols-3 gap-px" style={{ background: 'var(--hairline)' }}>
            {[
              { label: 'TOTAL WORDS', value: words.length },
              { label: 'MASTERED', value: words.filter((w) => w.mastered).length },
              { label: 'TO REVIEW', value: words.filter((w) => !w.mastered).length },
            ].map((s) => (
              <div key={s.label} className="py-8 px-6 text-center" style={{ background: 'var(--bg-base)' }}>
                <div className="display-title text-4xl" style={{ color: 'var(--white)' }}>{s.value}</div>
                <div className="text-[9px] tracking-[0.18em] mt-3" style={{ color: 'var(--text-muted)' }}>{s.label}</div>
              </div>
            ))}
          </div>
        </section>

        <div className="pt-8 border-t text-[10px] tracking-[0.15em]" style={{ borderColor: 'var(--hairline)', color: 'var(--text-muted)' }}>
          LISTENAI · CINEMATIC EDITION · V1.0<br />LOCAL-FIRST · PRIVACY PRESERVED
        </div>
      </div>
    </div>
  )
}
