/** AI 学习页 —— 高级数字杂志目录式布局 */
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowUpRight, Loader2, RefreshCw, Check, X, Sparkles, LibraryBig } from 'lucide-react'
import { listenAPI } from '../api/client'
import type { Recording, Word, Practice } from '../types'

interface GrammarAnalysis {
  seq: number
  sentence: string
  structure: string
  explanation: string
  expressions: string[]
}

const MODULES = [
  { num: '01', en: 'VOCABULARY', zh: '重点词汇', desc: '从真实转写中提取的高频生词与释义', key: 'vocabulary' },
  { num: '02', en: 'SENTENCE', zh: '重点句子', desc: '值得收藏与反复聆听的表达式', key: 'sentences' },
  { num: '03', en: 'GRAMMAR', zh: '语法解析', desc: '长难句结构与口语表达拆解', key: 'grammar' },
  { num: '04', en: 'LISTENING', zh: '听力训练', desc: '基于你的录音生成练习题', key: 'listening' },
  { num: '05', en: 'REVIEW', zh: '复习记录', desc: '已掌握与待复习的单词', key: 'review' },
  { num: '06', en: 'INSIGHTS', zh: '学习分析', desc: 'AI 生成的听力学习总结', key: 'insights' },
]

export default function Learn() {
  const [recordings, setRecordings] = useState<Recording[]>([])
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [words, setWords] = useState<Word[]>([])
  const [practices, setPractices] = useState<Practice[]>([])
  const [summary, setSummary] = useState('')
  const [loading, setLoading] = useState(false)
  const [analyzing, setAnalyzing] = useState(false)
  const [llmReady, setLlmReady] = useState(false)
  const [grammar, setGrammar] = useState<GrammarAnalysis[] | null>(null)
  const [grammarBusy, setGrammarBusy] = useState(false)
  const [grammarError, setGrammarError] = useState('')
  const [booksCount, setBooksCount] = useState(0)
  const navigate = useNavigate()

  useEffect(() => {
    listenAPI.listRecordings().then((r) => {
      setRecordings(r.filter((x) => x.status === 'completed'))
      if (r.length) setSelectedId(r[0].id)
    }).catch(() => {})
    listenAPI.getSettings().then((s) => setLlmReady(!!s.system_info?.llm_available)).catch(() => {})
    listenAPI.listWords().then(setWords).catch(() => {})
    listenAPI.listBooks().then((b) => setBooksCount(b.length)).catch(() => {})
  }, [])

  useEffect(() => {
    if (!selectedId) return
    setLoading(true)
    Promise.all([
      listenAPI.listPractices(selectedId).catch(() => []),
    ]).then(([p]) => { setPractices(p); setLoading(false) })
    const rec = recordings.find((r) => r.id === selectedId)
    if (rec?.summary) setSummary(rec.summary)
  }, [selectedId, recordings])

  const handleAnalyze = async () => {
    if (!selectedId) return
    setAnalyzing(true)
    try {
      const result = await listenAPI.analyze(selectedId)
      setWords(result.vocabulary)
      if (typeof result.summary === 'string') setSummary(result.summary)
    } catch { /* 静默 */ } finally { setAnalyzing(false) }
  }

  const handleGeneratePractice = async () => {
    if (!selectedId) return
    setLoading(true)
    try { setPractices(await listenAPI.generatePractice(selectedId)) } catch { /* 静默 */ }
    finally { setLoading(false) }
  }

  /** 03 语法解析：长难句结构与口语表达拆解（基于选中录音的真实转写） */
  const handleGrammar = async () => {
    if (!selectedId) return
    setGrammarBusy(true)
    setGrammarError('')
    try {
      const res = await listenAPI.grammarBreakdown(selectedId)
      if (res.error) setGrammarError(res.error)
      else setGrammar(res.analyses || [])
    } catch (e) {
      setGrammarError(e instanceof Error ? e.message : '拆解失败')
    } finally { setGrammarBusy(false) }
  }

  return (
    <div className="px-6 md:px-16 pb-20 fade-in">
      <div className="max-w-6xl mx-auto">
        {/* 标题 */}
        <div className="py-12 md:py-16 border-b" style={{ borderColor: 'var(--hairline)' }}>
          <div className="eyebrow mb-4">YOUR LEARNING JOURNEY</div>
          <h1 className="display-title text-4xl md:text-6xl" style={{ color: 'var(--white)' }}>
            今日学习
          </h1>
          <div className="flex flex-wrap items-center gap-4 mt-8">
            {recordings.length > 0 ? (
              <select value={selectedId || ''} onChange={(e) => setSelectedId(Number(e.target.value))}
                className="px-4 py-2 text-xs tracking-wider">
                {recordings.map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}
              </select>
            ) : (
              <Link to="/record" className="btn-cinema">开始第一段听力</Link>
            )}
            <button onClick={handleAnalyze} disabled={!selectedId || analyzing} className="btn-cinema py-2.5">
              {analyzing ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
              {analyzing ? 'ANALYZING...' : 'AI 分析'}
            </button>
            {!llmReady && (
              <span className="text-[10px] tracking-wider" style={{ color: 'var(--warning, #D69A62)' }}>
                ⚠ 配置 LLM API 后可生成完整分析
              </span>
            )}
          </div>
        </div>

        {/* 杂志目录网格 */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-px mt-px" style={{ background: 'var(--hairline)' }}>
          {MODULES.map((m) => (
            <div key={m.key} className="p-8 md:p-10 min-h-[220px] flex flex-col justify-between transition-colors hover:bg-white/[0.02]" style={{ background: 'var(--bg-base)' }}>
              <div>
                <div className="font-display text-5xl mb-6" style={{ color: 'var(--accent)', opacity: 0.7 }}>{m.num}</div>
                <div className="eyebrow mb-3">{m.en}</div>
                <h3 className="text-xl tracking-wide mb-3" style={{ color: 'var(--white)' }}>{m.zh}</h3>
                <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>{m.desc}</p>
              </div>

              {/* 模块内容预览 */}
              <div className="mt-8">
                {m.key === 'vocabulary' && words.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {words.slice(0, 5).map((w) => (
                      <span key={w.id} className="px-2 py-1 border text-[10px] tracking-wider" style={{ borderColor: 'var(--hairline)', color: 'var(--silver)' }}>
                        {w.word}
                      </span>
                    ))}
                    <Link to="/profile" className="text-[10px] tracking-wider text-accent hover:underline">VIEW ALL →</Link>
                  </div>
                )}
                {m.key === 'grammar' && (
                  <div className="space-y-3">
                    <button onClick={handleGrammar} disabled={!selectedId || grammarBusy}
                      className="flex items-center gap-2 text-[10px] tracking-[0.15em] text-accent hover:text-white transition-colors disabled:opacity-40">
                      {grammarBusy ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} />}
                      {grammarBusy ? '拆解中...' : '长难句结构与口语表达拆解 →'}
                    </button>
                    <button onClick={() => navigate('/books')}
                      className="flex items-center gap-2 text-[10px] tracking-[0.15em] hover:text-white transition-colors"
                      style={{ color: 'var(--text-secondary)' }}>
                      <LibraryBig size={12} /> 以书本为依据精读 {booksCount > 0 ? `(${booksCount} 本)` : '→'}
                    </button>
                  </div>
                )}
                {m.key === 'listening' && (
                  <button onClick={handleGeneratePractice} disabled={!selectedId || loading}
                    className="flex items-center gap-2 text-[10px] tracking-[0.15em] text-accent hover:text-white transition-colors disabled:opacity-40">
                    {loading ? <Loader2 size={12} className="animate-spin" /> : <ArrowUpRight size={12} />}
                    {practices.length ? `${practices.length} QUESTIONS READY` : 'GENERATE EXERCISES'}
                  </button>
                )}
                {m.key === 'insights' && (
                  <div className="text-[10px] leading-relaxed line-clamp-3" style={{ color: 'var(--text-secondary)' }}>
                    {summary || (llmReady ? '点击 AI 分析生成学习总结' : '需要 LLM API')}
                  </div>
                )}
                {m.key === 'review' && (
                  <Link to="/profile" className="flex items-center gap-2 text-[10px] tracking-[0.15em] text-accent hover:text-white transition-colors">
                    <ArrowUpRight size={12} /> MANAGE WORDS
                  </Link>
                )}
              </div>
            </div>
          ))}
        </div>

        {/* 单词本 */}
        {words.length > 0 && (
          <section className="mt-20">
            <div className="flex items-end justify-between mb-8">
              <div>
                <div className="eyebrow mb-3">VOCABULARY LIST</div>
                <h2 className="display-title text-3xl" style={{ color: 'var(--white)' }}>生词本</h2>
              </div>
              <span className="text-[10px] tracking-[0.15em]" style={{ color: 'var(--text-muted)' }}>{words.length} WORDS</span>
            </div>
            <div className="border-t" style={{ borderColor: 'var(--hairline)' }}>
              {words.map((w) => (
                <div key={w.id} className="flex items-center gap-6 py-5 border-b group" style={{ borderColor: 'var(--hairline)' }}>
                  <span className="font-display text-xl w-40 truncate" style={{ color: 'var(--white)' }}>{w.word}</span>
                  <span className="text-xs w-32" style={{ color: 'var(--accent)' }}>{w.phonetic || '—'}</span>
                  <span className="text-xs flex-1" style={{ color: 'var(--text-secondary)' }}>{w.meaning || '—'}</span>
                  <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>×{w.frequency}</span>
                  <button onClick={() => listenAPI.updateWord(w.id, { mastered: !w.mastered }).then(() => {
                    setWords((prev) => prev.map((x) => x.id === w.id ? { ...x, mastered: !x.mastered } : x))
                  })} className="opacity-50 hover:opacity-100 transition-opacity" style={{ color: w.mastered ? 'var(--accent)' : 'var(--text-muted)' }}>
                    {w.mastered ? <Check size={15} /> : <X size={15} />}
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* 练习题 */}
        {practices.length > 0 && (
          <section className="mt-20">
            <div className="eyebrow mb-3">LISTENING EXERCISES</div>
            <h2 className="display-title text-3xl mb-8" style={{ color: 'var(--white)' }}>听力练习</h2>
            <div className="space-y-8">
              {practices.map((p) => (
                <div key={p.id} className="glass-panel p-8">
                  <div className="eyebrow mb-4">{p.type.toUpperCase()}</div>
                  <p className="text-base mb-5" style={{ color: 'var(--white)' }}>{p.question}</p>
                  {p.options && (
                    <div className="space-y-2 mb-5">
                      {JSON.parse(p.options).map((opt: string, i: number) => (
                        <div key={i} className="text-sm py-2 px-4 border" style={{ borderColor: 'var(--hairline)', color: 'var(--text-secondary)' }}>{opt}</div>
                      ))}
                    </div>
                  )}
                  <div className="text-xs" style={{ color: 'var(--accent)' }}>ANSWER: {p.answer}</div>
                  {p.explanation && <div className="text-xs mt-2" style={{ color: 'var(--text-muted)' }}>{p.explanation}</div>}
                </div>
              ))}
            </div>
          </section>
        )}

        {/* 长难句拆解结果 */}
        {(grammarError || grammar) && (
          <section className="mt-20">
            <div className="eyebrow mb-3">GRAMMAR BREAKDOWN · 语法解析</div>
            <h2 className="display-title text-3xl mb-8" style={{ color: 'var(--white)' }}>长难句拆解</h2>
            {grammarError ? (
              <div className="glass-panel p-6 text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                {grammarError}
                <div className="mt-3">
                  <Link to="/profile" className="text-accent hover:underline">去配置 LLM API →</Link>
                </div>
              </div>
            ) : grammar && grammar.length === 0 ? (
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>没有可展示的分析结果。</p>
            ) : (
              <div className="space-y-6">
                {grammar!.map((g, i) => (
                  <div key={i} className="glass-panel p-8">
                    <div className="eyebrow mb-4">SENTENCE {String(i + 1).padStart(2, '0')}</div>
                    <p className="text-base leading-relaxed mb-5" style={{ color: 'var(--white)' }}>{g.sentence}</p>
                    <div className="text-xs mb-3" style={{ color: 'var(--accent)' }}>结构：{g.structure}</div>
                    <div className="text-xs leading-relaxed mb-4" style={{ color: 'var(--text-secondary)' }}>{g.explanation}</div>
                    {g.expressions && g.expressions.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {g.expressions.map((ex, j) => (
                          <span key={j} className="px-2 py-1 border text-[10px]" style={{ borderColor: 'var(--hairline)', color: 'var(--silver)' }}>{ex}</span>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  )
}
