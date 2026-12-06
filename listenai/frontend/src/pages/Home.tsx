/** 首页 —— 电影海报式全屏视觉 + 杂志分栏 */
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Play, Bookmark, Sparkles, Mic2, AudioLines, Languages, BrainCircuit, Clock3 } from 'lucide-react'
import { listenAPI, formatTime } from '../api/client'
import { useStore } from '../store/useStore'
import type { Recording } from '../types'
import ImportAudio from '../components/ImportAudio'
import MicRecorder from '../components/MicRecorder'

export default function Home() {
  const [recent, setRecent] = useState<Recording[]>([])
  const [offline, setOffline] = useState(false)
  const { settings } = useStore()

  useEffect(() => {
    listenAPI.listRecordings().then((r) => { setRecent(r.slice(0, 3)); setOffline(false) }).catch(() => setOffline(true))
  }, [])

  const features = [
    { en: 'LISTEN', zh: '聆听', desc: '后台录制系统音频与麦克风', icon: Mic2 },
    { en: 'TRANSCRIBE', zh: '转写', desc: '逐句英文转写，精准时间戳', icon: AudioLines },
    { en: 'TRANSLATE', zh: '理解', desc: '中英逐句对照，语境释义', icon: Languages },
    { en: 'LEARN', zh: '精进', desc: '生词、语法与听力训练', icon: BrainCircuit },
  ]

  return (
    <div className="fade-in">
      {/* 主视觉 —— 全屏电影海报 */}
      <section className="relative min-h-[88vh] md:min-h-screen flex flex-col justify-center items-start px-8 md:px-20 lg:px-32 overflow-hidden">
        {/* 光晕层 */}
        <div className="absolute inset-0 pointer-events-none slow-zoom"
          style={{ background: 'var(--hero-glow)' }} />

        {/* 顶部 eyebrow */}
        <div className="relative z-10 eyebrow fade-up mb-8">
          INTELLIGENT LISTENING COMPANION — VOL. 01
        </div>

        {/* 主标题 */}
        <h1 className="display-title text-white text-[clamp(3.5rem,11vw,9rem)] fade-up delay-1">
          LISTENAI
        </h1>
        <p className="display-title text-[clamp(1.1rem,3vw,2.2rem)] tracking-[0.28em] mt-2 fade-up delay-2"
          style={{ color: 'var(--silver)' }}>
          THE ART OF LISTENING
        </p>

        {/* 分隔线 */}
        <div className="w-24 h-px my-8 fade-up delay-2" style={{ background: 'var(--accent)' }} />

        <p className="text-sm md:text-base tracking-[0.12em] fade-up delay-3" style={{ color: 'var(--text-secondary)' }}>
          Listen. Understand. Remember.
        </p>
        <p className="mt-3 text-base md:text-lg tracking-[0.08em] fade-up delay-3" style={{ color: 'var(--text-primary)' }}>
          听见英语，理解世界。
        </p>

        {/* 主操作按钮 */}
        <div className="flex flex-wrap items-center gap-4 mt-12 fade-up delay-4">
          <Link to="/record" className="btn-cinema group">
            <span className="w-1.5 h-1.5 rounded-full bg-accent breathe" />
            START LISTENING &nbsp;·&nbsp; 开始听力
            <ArrowRight size={14} className="group-hover:translate-x-1 transition-transform" />
          </Link>
          <ImportAudio variant="inline" />
          <MicRecorder compact />
        </div>

        {/* 底部元信息 */}
        <div className="absolute bottom-10 left-8 md:left-20 lg:left-32 right-8 flex items-end justify-between fade-up delay-4">
          <div className="hidden md:block text-[10px] tracking-[0.2em] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
            <div>WINDOWS · LOCAL-FIRST · AI-POWERED</div>
            <div className="mt-1">PRIVACY PRESERVED — ALL DATA STAYS ON YOUR DEVICE</div>
          </div>
          <div className="flex items-center gap-3 text-[10px] tracking-[0.15em]" style={{ color: 'var(--text-muted)' }}>
            <span className={`w-1.5 h-1.5 rounded-full ${offline ? 'bg-text-muted' : 'bg-accent animate-pulse'}`} />
            {offline ? 'OFFLINE MODE' : 'SYSTEM READY'}
          </div>
        </div>
      </section>

      {/* 杂志分栏 —— 功能 */}
      <section className="px-8 md:px-20 lg:px-32 py-24 border-t" style={{ borderColor: 'var(--hairline)' }}>
        <div className="flex items-end justify-between mb-14">
          <div>
            <div className="eyebrow mb-3">THE EXPERIENCE</div>
            <h2 className="display-title text-4xl md:text-5xl" style={{ color: 'var(--white)' }}>一次完整的聆听</h2>
          </div>
          <span className="hidden md:block text-xs tracking-[0.2em]" style={{ color: 'var(--text-muted)' }}>01 — 04</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-px" style={{ background: 'var(--hairline)' }}>
          {features.map((f, i) => (
            <Link key={f.en} to={i === 0 ? '/record' : i === 3 ? '/learn' : '/record'}
              className="group p-8 lg:p-10 transition-colors duration-300 hover:bg-white/[0.03]"
              style={{ background: 'var(--bg-base)' }}>
              <div className="flex items-start justify-between mb-16">
                <f.icon size={22} strokeWidth={1.2} style={{ color: 'var(--accent)' }} />
                <span className="font-display text-4xl" style={{ color: 'var(--text-muted)', opacity: 0.5 }}>
                  0{i + 1}
                </span>
              </div>
              <div className="eyebrow mb-3">{f.en}</div>
              <h3 className="text-xl tracking-wider mb-3" style={{ color: 'var(--white)' }}>{f.zh}</h3>
              <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>{f.desc}</p>
              <ArrowRight size={14} className="mt-6 opacity-0 group-hover:opacity-100 transition-all group-hover:translate-x-1"
                style={{ color: 'var(--accent)' }} />
            </Link>
          ))}
        </div>
      </section>

      {/* 杂志分栏 —— 最近听力 / 今日 */}
      <section className="px-8 md:px-20 lg:px-32 py-24 border-t" style={{ borderColor: 'var(--hairline)' }}>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-12 lg:gap-16">
          {/* 最近听力 */}
          <div className="lg:col-span-2">
            <div className="flex items-end justify-between mb-10">
              <div>
                <div className="eyebrow mb-3">RECENT SESSIONS</div>
                <h2 className="display-title text-4xl" style={{ color: 'var(--white)' }}>最近听力</h2>
              </div>
              <Link to="/history" className="text-[10px] tracking-[0.2em] hover:text-white transition-colors flex items-center gap-2"
                style={{ color: 'var(--text-muted)' }}>
                VIEW ALL <ArrowRight size={12} />
              </Link>
            </div>

            {recent.length === 0 ? (
              <div className="py-16 border-t border-b text-center" style={{ borderColor: 'var(--hairline)' }}>
                <p className="display-title text-2xl italic mb-3" style={{ color: 'var(--text-muted)' }}>No sessions yet</p>
                <p className="text-xs tracking-wider" style={{ color: 'var(--text-muted)' }}>你的聆听旅程，从第一次开始。</p>
                <Link to="/record" className="btn-cinema mt-8 inline-flex">开始第一次聆听</Link>
              </div>
            ) : (
              <div>
                {recent.map((r, i) => (
                  <Link key={r.id} to={`/transcript/${r.id}`}
                    className="group flex items-center gap-6 py-6 border-b transition-colors hover:bg-white/[0.02]"
                    style={{ borderColor: 'var(--hairline)' }}>
                    <span className="font-display text-2xl w-10" style={{ color: 'var(--text-muted)' }}>0{i + 1}</span>
                    <div className="flex-1 min-w-0">
                      <h4 className="text-base tracking-wide truncate group-hover:text-white transition-colors"
                        style={{ color: 'var(--text-primary)' }}>{r.title}</h4>
                      <div className="flex items-center gap-4 mt-2 text-[10px] tracking-[0.12em]" style={{ color: 'var(--text-muted)' }}>
                        <span className="flex items-center gap-1"><Clock3 size={11} />{formatTime(r.duration_ms)}</span>
                        <span>{r.segment_count} SEGMENTS</span>
                        <span>{r.source.toUpperCase()}</span>
                      </div>
                    </div>
                    <Play size={15} className="opacity-0 group-hover:opacity-100 transition-opacity" style={{ color: 'var(--accent)' }} />
                  </Link>
                ))}
              </div>
            )}
          </div>

          {/* 今日学习 */}
          <div>
            <div className="eyebrow mb-3">TODAY'S NOTES</div>
            <h2 className="display-title text-4xl mb-10" style={{ color: 'var(--white)' }}>今日笔记</h2>
            <div className="space-y-px" style={{ background: 'var(--hairline)' }}>
              {[
                { icon: Bookmark, label: '收藏句子', value: '—', to: '/history' },
                { icon: Sparkles, label: 'AI 学习报告', value: (settings.system_info?.llm_available ? 'READY' : 'SETUP'), to: '/learn' },
                { icon: AudioLines, label: '累计听力', value: recent.length ? `${recent.length} SESSIONS` : '—', to: '/history' },
              ].map((item) => (
                <Link key={item.label} to={item.to}
                  className="flex items-center justify-between p-6 transition-colors hover:bg-white/[0.03]"
                  style={{ background: 'var(--bg-base)' }}>
                  <div className="flex items-center gap-4">
                    <item.icon size={17} strokeWidth={1.2} style={{ color: 'var(--accent)' }} />
                    <span className="text-sm tracking-wide" style={{ color: 'var(--text-secondary)' }}>{item.label}</span>
                  </div>
                  <span className="font-display text-xl" style={{ color: 'var(--silver)' }}>{item.value}</span>
                </Link>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 页脚引言 */}
      <section className="px-8 md:px-20 lg:px-32 py-20 border-t" style={{ borderColor: 'var(--hairline)' }}>
        <p className="display-title text-2xl md:text-4xl italic text-center max-w-3xl mx-auto leading-relaxed"
          style={{ color: 'var(--silver)' }}>
          "Let every moment of listening become a moment of understanding."
        </p>
        <p className="text-center mt-6 text-xs tracking-[0.2em]" style={{ color: 'var(--text-muted)' }}>
          — LISTENAI · THE ART OF LISTENING
        </p>
      </section>
    </div>
  )
}
