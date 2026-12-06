/** 双语字幕页 —— 高级杂志阅读排版 + AI 单词解析面板 */
import { useEffect, useRef, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { ArrowLeft, Play, Pause, Repeat, Repeat2, Bookmark, Copy, Languages, Eye, EyeOff, Type, Loader2, BookOpenCheck } from 'lucide-react'
import { listenAPI, formatTime, formatSRT } from '../api/client'
import { useStore } from '../store/useStore'
import type { Recording, Segment } from '../types'

interface TermInfo {
  term: string
  word: string
  type: 'word' | 'phrase' | 'collocation' | 'idiom'
  phonetic: string
  pos: string
  meaning: string
  literal: string
  usage: string
  structure: string
  example: string
  collocations: string[]
  source?: 'dictionary' | 'dictionary_miss' | 'ai'
  source_name?: string
}

const TYPE_LABEL: Record<string, string> = {
  word: '单词',
  phrase: '短语',
  collocation: '固定搭配',
  idiom: '习语',
}

export default function Transcript() {
  const { id } = useParams()
  const navigate = useNavigate()
  const recId = Number(id)
  const { setActiveRecording } = useStore()

  const [recording, setRecording] = useState<Recording | null>(null)
  const [loading, setLoading] = useState(true)
  const [showZh, setShowZh] = useState(true)
  const [fontSize, setFontSize] = useState(20)
  const [playingId, setPlayingId] = useState<number | null>(null)
  const [wordInfo, setWordInfo] = useState<TermInfo | null>(null)
  const [wordLoading, setWordLoading] = useState(false)
  const [queryInput, setQueryInput] = useState('')
  const [lastQuery, setLastQuery] = useState('')
  const [lastContext, setLastContext] = useState('')
  const [retrying, setRetrying] = useState(false)
  const [pollToken, setPollToken] = useState(0)
  const [loopSegment, setLoopSegment] = useState(false)
  const [loopAll, setLoopAll] = useState(false)
  const loopRef = useRef(false)
  const audioRef = useRef<HTMLAudioElement | null>(null)

  useEffect(() => {
    if (!recId) return
    setLoading(true)
    const load = async () => {
      try {
        const r = await listenAPI.getRecording(recId)
        setRecording(r)
        setActiveRecording(r)

        // 后端仍在处理时轮询等待
        if (r.status === 'processing' || r.status === 'recording') {
          const poll = setInterval(async () => {
            try {
              const updated = await listenAPI.getRecording(recId)
              setRecording(updated)
              if (updated.status === 'completed' || updated.status === 'failed') clearInterval(poll)
            } catch { /* 静默 */ }
          }, 2000)
          return () => clearInterval(poll)
        }
      } catch { /* 静默 */ } finally { setLoading(false) }
    }
    load()
  }, [recId, setActiveRecording, pollToken])

  const retry = async () => {
    if (!recId || retrying) return
    setRetrying(true)
    try {
      await listenAPI.reprocess(recId)
      setPollToken((t) => t + 1)
    } catch (e) {
      setRecording((r) => r ? {
        ...r,
        error_message: e instanceof Error ? e.message : '重新提交失败',
      } : r)
    } finally {
      setRetrying(false)
    }
  }

  const playSegment = (seg: Segment) => {
    if (!recording?.audio_path) return
    if (playingId === seg.id && audioRef.current) {
      audioRef.current.pause()
      setPlayingId(null)
      return
    }
    const audio = audioRef.current || new Audio(listenAPI.audioUrl(recId))
    audioRef.current = audio
    audio.preload = 'metadata'
    audio.currentTime = seg.start_ms / 1000
    audio.ontimeupdate = () => {
      if (audio.currentTime * 1000 >= seg.end_ms) {
        if (loopRef.current) {
          // 单句循环：回到本句开头继续播，可反复精听
          audio.currentTime = seg.start_ms / 1000
          audio.play().catch(() => {})
        } else {
          audio.pause()
          setPlayingId(null)
        }
      }
    }
    audio.play().then(() => setPlayingId(seg.id)).catch(() => {})
  }

  const toggleLoop = () => {
    loopRef.current = !loopRef.current
    setLoopSegment(loopRef.current)
  }

  const explain = async (term: string, context: string, forceAi = false) => {
    const clean = term.replace(/^[^a-zA-Z]+|[^a-zA-Z'-]+$/g, '').trim()
    if (!clean || clean.length < 2) return
    setLastQuery(clean)
    setLastContext(context)
    setWordLoading(true)
    try {
      const info = await listenAPI.explainWord(clean, context, forceAi)
      setWordInfo(info)
    } catch (e) {
      const msg = e instanceof Error ? e.message : '查询失败'
      setWordInfo({
        term: clean, word: clean, type: 'word', phonetic: '—', pos: '—',
        meaning: msg, literal: '', usage: '', structure: '', example: '', collocations: [],
      })
    } finally { setWordLoading(false) }
  }

  // 单击单词
  const handleWordClick = (word: string, context: string) => {
    // 若用户是划选了文本后松开，onClick 也会触发——交给 onMouseUp 处理，避免覆盖
    const sel = window.getSelection()?.toString().trim()
    if (sel && /\s/.test(sel)) return
    explain(word, context)
  }

  // 划选任意连续文本（短语 / 固定搭配）后查询
  const handleSelection = (fallbackContext: string) => {
    setTimeout(() => {
      const sel = window.getSelection()?.toString().replace(/\s+/g, ' ').trim()
      if (sel && /\s/.test(sel) && sel.length < 120) {
        explain(sel, fallbackContext)
      }
    }, 0)
  }

  // 手动输入查询（单词或短语）
  const handleManualQuery = () => {
    const q = queryInput.trim()
    if (q) explain(q, lastQuery ? `相关上下文：${lastQuery}` : '')
  }

  const toggleFavorite = async (seg: Segment) => {
    try {
      const updated = await listenAPI.updateSegment(recId, seg.id, { is_favorite: !seg.is_favorite })
      setRecording((r) => r ? { ...r, segments: r.segments?.map((s) => s.id === seg.id ? updated : s) } : r)
    } catch { /* 静默 */ }
  }

  const copySegment = (seg: Segment) => {
    navigator.clipboard.writeText(`${seg.text_en}\n${seg.text_zh || ''}`)
  }

  const segments = recording?.segments || []

  return (
    <div className="min-h-[calc(100vh-5rem)] px-6 md:px-16 pb-20">
      {/* 顶部 */}
      <div className="max-w-6xl mx-auto">
        <div className="flex items-center justify-between py-6 border-b" style={{ borderColor: 'var(--hairline)' }}>
          <button onClick={() => navigate(-1)} className="flex items-center gap-2 text-text-muted hover:text-white transition-colors text-xs tracking-[0.15em]">
            <ArrowLeft size={16} strokeWidth={1.4} /> BACK
          </button>
          <span className="eyebrow">TRANSCRIPT / ARCHIVE</span>
          <div className="flex items-center gap-4">
            <button onClick={() => setShowZh(!showZh)} className="text-text-muted hover:text-white transition-colors" title={showZh ? '隐藏中文' : '显示中文'}>
              {showZh ? <Eye size={16} strokeWidth={1.4} /> : <EyeOff size={16} strokeWidth={1.4} />}
            </button>
            <button onClick={() => setFontSize(fontSize >= 26 ? 16 : fontSize + 2)} className="text-text-muted hover:text-white transition-colors" title="调整字号">
              <Type size={16} strokeWidth={1.4} />
            </button>
          </div>
        </div>

        {/* 标题区 */}
        <div className="py-12 md:py-16 border-b" style={{ borderColor: 'var(--hairline)' }}>
          <div className="eyebrow mb-4 fade-up">SESSION {String(recId).padStart(3, '0')} — TRANSCRIPT</div>
          <h1 className="display-title text-4xl md:text-6xl fade-up delay-1" style={{ color: 'var(--white)' }}>
            {recording?.title || 'Loading...'}
          </h1>
          <div className="flex flex-wrap items-center gap-6 mt-6 text-[10px] tracking-[0.15em]" style={{ color: 'var(--text-muted)' }}>
            <span>{recording?.started_at ? new Date(recording.started_at).toLocaleString('zh-CN') : '—'}</span>
            <span className="w-8 h-px" style={{ background: 'var(--hairline-strong)' }} />
            <span>{formatTime(recording?.duration_ms || 0)}</span>
            <span className="w-8 h-px" style={{ background: 'var(--hairline-strong)' }} />
            <span>{segments.length} SEGMENTS</span>
            <span className="w-8 h-px" style={{ background: 'var(--hairline-strong)' }} />
            <span className={recording?.translation_status === 'done' ? 'text-accent' : ''}>
              {recording?.translation_status === 'done' ? 'TRANSLATED' : recording?.translation_status === 'failed' ? 'TRANSLATION NEEDS API' : 'PENDING'}
            </span>
          </div>
        </div>

        {/* 全文播放器：音频持久保存在后端，刷新/关闭页面后仍可播放 */}
        {recording?.audio_path && (
          <div className="py-6 border-b" style={{ borderColor: 'var(--hairline)' }}>
            <div className="flex flex-wrap items-center gap-5">
              <div className="shrink-0">
                <div className="eyebrow">FULL AUDIO</div>
                <div className="text-[10px] mt-1" style={{ color: 'var(--text-muted)' }}>
                  全文播放 · 可拖动进度
                </div>
              </div>
              <audio key={`${recId}-all`} controls preload="metadata" loop={loopAll}
                src={listenAPI.audioUrl(recId)}
                className="flex-1 min-w-[220px]" style={{ height: 34 }} />
              <button onClick={() => setLoopAll(!loopAll)}
                className="flex items-center gap-2 px-3 py-2 border text-[10px] tracking-[0.15em] transition-colors"
                style={{
                  borderColor: loopAll ? 'var(--accent)' : 'var(--hairline-strong)',
                  color: loopAll ? 'var(--accent)' : 'var(--text-secondary)',
                }}
                title="循环播放整篇音频">
                <Repeat size={13} strokeWidth={1.4} /> 全文循环
              </button>
            </div>
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center py-32">
            <Loader2 size={24} className="animate-spin text-accent" />
          </div>
        ) : recording?.status === 'processing' ? (
          <div className="text-center py-32 max-w-xl mx-auto">
            <div className="display-title text-3xl italic mb-4" style={{ color: 'var(--silver)' }}>
              Transcribing... {recording.progress ?? 0}%
            </div>
            <div className="h-1 w-full mb-6" style={{ background: 'var(--hairline)' }}>
              <div className="h-1 transition-all duration-500"
                style={{ width: `${recording.progress ?? 0}%`, background: 'var(--accent)' }} />
            </div>
            <p className="text-xs tracking-[0.15em] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              正在本地转写，完成后自动显示。<br />
              转写在后端进行，请勿关闭后端终端窗口；可以安全关闭或刷新本页面。
            </p>
          </div>
        ) : recording?.status === 'failed' ? (
          <div className="text-center py-32 max-w-xl mx-auto">
            <div className="display-title text-3xl italic mb-4" style={{ color: 'var(--text-muted)' }}>
              Transcription interrupted
            </div>
            <p className="text-xs leading-relaxed mb-8" style={{ color: 'var(--text-secondary)' }}>
              {recording.error_message || '转写失败，可点击下方按钮重试。'}
            </p>
            <button onClick={retry} disabled={retrying} className="btn-cinema mx-auto">
              {retrying ? '重新提交中...' : '重新转写 · RETRY'}
            </button>
          </div>
        ) : segments.length === 0 ? (
          <div className="text-center py-32">
            <p className="display-title text-3xl italic mb-4" style={{ color: 'var(--text-muted)' }}>No transcript yet</p>
            <p className="text-xs tracking-wider" style={{ color: 'var(--text-muted)' }}>这段录音还没有可显示的转写内容。</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-12 lg:gap-16 pt-4">
            {/* 正文 —— 杂志式逐句 */}
            <div>
              {segments.map((seg) => (
                <article key={seg.id}
                  className={`group relative py-10 md:py-12 border-b transition-colors ${playingId === seg.id ? 'bg-white/[0.03]' : ''}`}
                  style={{ borderColor: 'var(--hairline)' }}>
                  {/* 序号 + 时间戳 */}
                  <div className="flex items-center justify-between mb-6">
                    <span className="eyebrow">TRANSCRIPT / {String(seg.seq + 1).padStart(3, '0')}</span>
                    <span className="font-display text-xs tabular-nums" style={{ color: 'var(--text-muted)' }}>
                      {formatSRT(seg.start_ms)}
                    </span>
                  </div>

                  {/* 英文原文 —— 大字号 */}
                  <p className="leading-[1.6] mb-5 cursor-text"
                    onMouseUp={() => handleSelection(seg.text_en)}
                    style={{ fontSize: `${fontSize}px`, color: 'var(--white)', fontFamily: 'var(--font-body)', fontWeight: 300 }}>
                    {seg.text_en.split(/(\s+)/).map((token, idx) => (
                      /^\s+$/.test(token) ? <span key={idx}>{token}</span> : (
                        <span key={idx} onClick={() => handleWordClick(token, seg.text_en)}
                          className="cursor-pointer hover:text-accent transition-colors border-b border-transparent hover:border-accent">
                          {token}
                        </span>
                      )
                    ))}
                  </p>

                  {/* 中文翻译 —— 小字号 */}
                  {showZh && seg.text_zh && (
                    <p className="text-[15px] leading-[1.8] tracking-wide mb-8" style={{ color: 'var(--text-secondary)' }}>
                      {seg.text_zh}
                    </p>
                  )}
                  {showZh && !seg.text_zh && (
                    <p className="text-xs italic mb-8" style={{ color: 'var(--text-muted)' }}>
                      翻译未配置 — 请在 .env 中设置 LLM API Key
                    </p>
                  )}

                  {/* 操作栏 */}
                  <div className="flex items-center gap-6 opacity-60 group-hover:opacity-100 transition-opacity">
                    <button onClick={() => playSegment(seg)} className="flex items-center gap-2 text-[10px] tracking-[0.15em] hover:text-white transition-colors" style={{ color: 'var(--text-secondary)' }}>
                      {playingId === seg.id ? <Pause size={13} /> : <Play size={13} />}
                      {playingId === seg.id ? 'PAUSE' : 'PLAY'}
                    </button>
                    <button onClick={toggleLoop}
                      className="flex items-center gap-2 text-[10px] tracking-[0.15em] hover:text-white transition-colors"
                      style={{ color: loopSegment ? 'var(--accent)' : 'var(--text-secondary)' }}
                      title="开启后，当前句子播完会自动回到开头重复播放">
                      <Repeat2 size={13} /> {loopSegment && playingId === seg.id ? 'LOOP ON' : 'LOOP'}
                    </button>
                    <button onClick={() => toggleFavorite(seg)} className="flex items-center gap-2 text-[10px] tracking-[0.15em] hover:text-white transition-colors"
                      style={{ color: seg.is_favorite ? 'var(--accent)' : 'var(--text-secondary)' }}>
                      <Bookmark size={13} fill={seg.is_favorite ? 'currentColor' : 'none'} />
                      {seg.is_favorite ? 'SAVED' : 'SAVE'}
                    </button>
                    <button onClick={() => copySegment(seg)} className="flex items-center gap-2 text-[10px] tracking-[0.15em] hover:text-white transition-colors" style={{ color: 'var(--text-secondary)' }}>
                      <Copy size={12} /> COPY
                    </button>
                  </div>
                </article>
              ))}
            </div>

            {/* 右侧 —— AI 单词 / 短语解析面板 */}
            <aside className="hidden lg:block">
              <div className="sticky top-28 glass-panel p-8">
                <div className="flex items-center gap-3 mb-6">
                  <BookOpenCheck size={17} strokeWidth={1.3} style={{ color: 'var(--accent)' }} />
                  <span className="eyebrow">WORD &amp; PHRASE INSIGHT</span>
                </div>

                {/* 手动查询：单词或短语 */}
                <div className="flex gap-2 mb-6">
                  <input
                    value={queryInput}
                    onChange={(e) => setQueryInput(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') handleManualQuery() }}
                    placeholder="输入单词或短语…"
                    className="flex-1 min-w-0 bg-transparent border-b text-sm py-2 outline-none focus:border-accent transition-colors"
                    style={{ borderColor: 'var(--hairline)', color: 'var(--white)' }}
                  />
                  <button onClick={handleManualQuery} disabled={wordLoading || !queryInput.trim()}
                    className="text-[10px] tracking-[0.12em] hover:text-white transition-colors disabled:opacity-40"
                    style={{ color: 'var(--accent)' }}>
                    查询
                  </button>
                </div>

                {wordLoading ? (
                  <div className="py-12 flex justify-center"><Loader2 size={20} className="animate-spin text-accent" /></div>
                ) : wordInfo ? (
                  <div className="fade-up">
                    <div className="flex flex-wrap items-center gap-3 mb-2">
                      <span className="font-display text-3xl leading-tight" style={{ color: 'var(--white)' }}>{wordInfo.term || wordInfo.word}</span>
                      <span className="text-[9px] tracking-[0.1em] px-2 py-0.5 rounded-full"
                        style={{ color: 'var(--accent)', border: '1px solid var(--accent)' }}>
                        {TYPE_LABEL[wordInfo.type] || '词语'}
                      </span>
                      {wordInfo.source && (
                        <span className="text-[9px] tracking-[0.1em] px-2 py-0.5 rounded-full"
                          style={{ color: 'var(--text-muted)', border: '1px solid var(--hairline)' }}>
                          {wordInfo.source === 'dictionary' ? (wordInfo.source_name || '离线词典') : wordInfo.source === 'ai' ? 'AI 解析' : '未收录'}
                        </span>
                      )}
                    </div>
                    {wordInfo.source === 'dictionary' && (
                      <button onClick={() => explain(wordInfo.term, lastContext, true)} disabled={wordLoading}
                        className="text-[10px] tracking-[0.12em] mb-5 hover:underline disabled:opacity-50"
                        style={{ color: 'var(--accent)' }}>
                        AI 深度解析（结合上下文 / 需配置 LLM）→
                      </button>
                    )}
                    {wordInfo.phonetic && wordInfo.phonetic !== '—' && (
                      <div className="text-sm mb-6" style={{ color: 'var(--accent)' }}>{wordInfo.phonetic}</div>
                    )}
                    <div className="hairline mb-6" />
                    {wordInfo.pos && wordInfo.pos !== '—' && (
                      <>
                        <div className="eyebrow mb-2">PART OF SPEECH</div>
                        <div className="text-sm mb-5" style={{ color: 'var(--silver)' }}>{wordInfo.pos}</div>
                      </>
                    )}
                    <div className="eyebrow mb-2">MEANING</div>
                    <div className="text-sm leading-relaxed mb-5" style={{ color: 'var(--silver)' }}>{wordInfo.meaning}</div>
                    {wordInfo.literal && (
                      <>
                        <div className="eyebrow mb-2">LITERAL 字面义</div>
                        <div className="text-sm leading-relaxed mb-5" style={{ color: 'var(--text-secondary)' }}>{wordInfo.literal}</div>
                      </>
                    )}
                    {wordInfo.structure && (
                      <>
                        <div className="eyebrow mb-2">STRUCTURE 结构</div>
                        <div className="text-sm leading-relaxed mb-5" style={{ color: 'var(--text-secondary)' }}>{wordInfo.structure}</div>
                      </>
                    )}
                    {wordInfo.usage && (
                      <>
                        <div className="eyebrow mb-2">USAGE 用法</div>
                        <div className="text-sm leading-relaxed mb-5" style={{ color: 'var(--text-secondary)' }}>{wordInfo.usage}</div>
                      </>
                    )}
                    {wordInfo.example && (
                      <>
                        <div className="eyebrow mb-2">EXAMPLE</div>
                        <div className="text-sm italic leading-relaxed mb-5" style={{ color: 'var(--text-secondary)' }}>“{wordInfo.example}”</div>
                      </>
                    )}
                    {wordInfo.collocations && wordInfo.collocations.length > 0 && (
                      <>
                        <div className="eyebrow mb-2">RELATED 相关搭配</div>
                        <div className="flex flex-wrap gap-2 mb-2">
                          {wordInfo.collocations.map((c, i) => (
                            <button key={i} onClick={() => { setQueryInput(c); explain(c, wordInfo.example || '') }}
                              className="text-[11px] px-2 py-1 rounded-full border hover:border-accent transition-colors"
                              style={{ borderColor: 'var(--hairline)', color: 'var(--text-secondary)' }}>
                              {c}
                            </button>
                          ))}
                        </div>
                      </>
                    )}
                  </div>
                ) : (
                  <div className="py-12 text-center">
                    <Languages size={28} strokeWidth={1} className="mx-auto mb-5" style={{ color: 'var(--text-muted)' }} />
                    <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                      单击英文单词，或<strong style={{ color: 'var(--silver)' }}>划选一段短语</strong>查询<br />
                      也可在上方直接输入单词 / 固定搭配
                    </p>
                  </div>
                )}

                <div className="hairline my-8" />
                <div className="text-[10px] tracking-[0.12em] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                  AI-POWERED ANALYSIS<br />WORDS · PHRASES · COLLOCATIONS
                </div>
              </div>
            </aside>
          </div>
        )}
      </div>
    </div>
  )
}
