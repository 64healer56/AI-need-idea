/** 历史记录页 —— 极简杂志目录风格 */
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Search, Trash2, RefreshCw, ArrowUpRight, Play, Pause } from 'lucide-react'
import { listenAPI, formatTime } from '../api/client'
import type { Recording } from '../types'

export default function History() {
  const [records, setRecords] = useState<Recording[]>([])
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(true)
  const [playingRecord, setPlayingRecord] = useState<number | null>(null)

  const load = () => {
    setLoading(true)
    listenAPI.listRecordings(query).then(setRecords).catch(() => {}).finally(() => setLoading(false))
  }

  useEffect(() => { load() }, [query])

  const handleDelete = async (id: number) => {
    if (!window.confirm('确定删除这条录音及其所有转写内容？')) return
    await listenAPI.deleteRecording(id)
    if (playingRecord === id) setPlayingRecord(null)
    load()
  }

  return (
    <div className="px-6 md:px-16 pb-20 fade-in">
      <div className="max-w-6xl mx-auto">
        {/* 标题 */}
        <div className="py-12 md:py-16 border-b" style={{ borderColor: 'var(--hairline)' }}>
          <div className="eyebrow mb-4">YOUR ARCHIVE</div>
          <h1 className="display-title text-4xl md:text-6xl" style={{ color: 'var(--white)' }}>听力档案</h1>

          {/* 搜索 */}
          <div className="flex items-center gap-3 mt-10 max-w-md">
            <Search size={15} strokeWidth={1.3} style={{ color: 'var(--text-muted)' }} />
            <input value={query} onChange={(e) => setQuery(e.target.value)}
              placeholder="SEARCH YOUR ARCHIVE..."
              className="flex-1 px-2 py-2 text-xs tracking-wider" />
          </div>
        </div>

        {/* 目录列表 */}
        {loading ? (
          <div className="py-32 text-center text-xs tracking-[0.2em]" style={{ color: 'var(--text-muted)' }}>LOADING...</div>
        ) : records.length === 0 ? (
          <div className="py-32 text-center">
            <p className="display-title text-3xl italic mb-4" style={{ color: 'var(--text-muted)' }}>The archive is empty</p>
            <p className="text-xs tracking-wider mb-8" style={{ color: 'var(--text-muted)' }}>每一次聆听，都值得被记住。</p>
            <Link to="/record" className="btn-cinema">开始聆听</Link>
          </div>
        ) : (
          <div className="mt-4">
            {/* 表头 */}
            <div className="hidden md:grid grid-cols-[100px_1fr_100px_120px_120px_80px] gap-6 py-5 text-[9px] tracking-[0.2em]" style={{ color: 'var(--text-muted)' }}>
              <span>DATE</span><span>SESSION TITLE</span><span>DURATION</span><span>SEGMENTS</span><span>PROGRESS</span><span className="text-right">ACTIONS</span>
            </div>

            {records.map((r, i) => (
              <div key={r.id}>
              <div className="grid grid-cols-1 md:grid-cols-[100px_1fr_100px_120px_120px_80px] gap-3 md:gap-6 py-7 border-t items-start md:items-center group transition-colors hover:bg-white/[0.02]"
                style={{ borderColor: 'var(--hairline)' }}>
                <div className="font-display text-lg" style={{ color: 'var(--text-muted)' }}>
                  {r.started_at ? new Date(r.started_at).toLocaleDateString('zh-CN', { month: '2-digit', day: '2-digit' }) : '—'}
                </div>

                <Link to={`/transcript/${r.id}`} className="group/title">
                  <div className="flex items-center gap-3">
                    <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>{String(i + 1).padStart(2, '0')}</span>
                    <h3 className="text-base tracking-wide truncate group-hover/title:text-white transition-colors" style={{ color: 'var(--text-primary)' }}>
                      {r.title}
                    </h3>
                  </div>
                  <div className="text-[10px] tracking-wider mt-2 md:hidden" style={{ color: 'var(--text-muted)' }}>
                    {formatTime(r.duration_ms)} · {r.segment_count} SEGMENTS · {r.status.toUpperCase()}
                  </div>
                </Link>

                <div className="hidden md:block text-xs tabular-nums" style={{ color: 'var(--text-secondary)' }}>{formatTime(r.duration_ms)}</div>
                <div className="hidden md:block text-xs" style={{ color: 'var(--text-secondary)' }}>{r.segment_count}</div>
                <div className="hidden md:block">
                  <div className="flex items-center gap-2">
                    <div className="w-12 h-px" style={{ background: 'var(--hairline-strong)' }}>
                      <div className="h-px transition-all" style={{ width: r.translation_status === 'done' ? '100%' : '30%', background: 'var(--accent)' }} />
                    </div>
                    <span className="text-[9px] tracking-wider" style={{ color: 'var(--text-muted)' }}>
                      {r.status === 'completed' ? r.translation_status === 'done' ? 'COMPLETE' : 'PARTIAL' : r.status.toUpperCase()}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-3 md:justify-end opacity-60 group-hover:opacity-100 transition-opacity">
                  <button onClick={() => setPlayingRecord(playingRecord === r.id ? null : r.id)}
                    className="hover:text-white transition-colors" style={{ color: playingRecord === r.id ? 'var(--accent)' : 'var(--text-secondary)' }}
                    title={playingRecord === r.id ? '收起播放器' : '播放这段音频'}>
                    {playingRecord === r.id ? <Pause size={14} strokeWidth={1.3} /> : <Play size={14} strokeWidth={1.3} />}
                  </button>
                  <Link to={`/transcript/${r.id}`} className="hover:text-white transition-colors" style={{ color: 'var(--text-secondary)' }} title="打开字幕页">
                    <ArrowUpRight size={15} strokeWidth={1.3} />
                  </Link>
                  <button onClick={() => listenAPI.retranslate(r.id)}
                    className="hover:text-white transition-colors hidden md:block" style={{ color: 'var(--text-secondary)' }} title="重新翻译">
                    <RefreshCw size={14} strokeWidth={1.3} />
                  </button>
                  <button onClick={() => handleDelete(r.id)}
                    className="hover:text-red-300/70 transition-colors" style={{ color: 'var(--text-muted)' }} title="删除">
                    <Trash2 size={14} strokeWidth={1.3} />
                  </button>
                </div>
              </div>
              {playingRecord === r.id && (
                <div className="pb-6">
                  <audio key={r.id} controls autoPlay preload="metadata"
                    src={listenAPI.audioUrl(r.id)} className="w-full" style={{ height: 34 }} />
                </div>
              )}
              </div>
            ))}
          </div>
        )}

        <div className="mt-20 pt-8 border-t text-[10px] tracking-[0.15em]" style={{ borderColor: 'var(--hairline)', color: 'var(--text-muted)' }}>
          {records.length} SESSIONS IN ARCHIVE · STORED LOCALLY ON THIS DEVICE
        </div>
      </div>
    </div>
  )
}
