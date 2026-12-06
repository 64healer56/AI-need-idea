/** 录音页面 —— 沉浸式电影界面 */
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft, Pause, Play, Square, Disc3, Settings2, Radio } from 'lucide-react'
import { listenAPI, connectTranscript, formatTime } from '../api/client'
import { useStore } from '../store/useStore'
import AudioWave from '../components/AudioWave'
import ImportAudio from '../components/ImportAudio'
import MicRecorder from '../components/MicRecorder'
import type { RealtimeSegment } from '../types'

const SOURCES = [
  { value: 'system' as const, label: '系统音频', desc: '捕获扬声器播放的声音', icon: Radio },
  { value: 'mic' as const, label: '麦克风', desc: '录制麦克风输入', icon: Disc3 },
  { value: 'both' as const, label: '混合', desc: '同时录制两者', icon: Settings2 },
]

export default function Record() {
  const navigate = useNavigate()
  const { recording, setRecording, liveSegments, setLiveSegments, refreshStatus } = useStore()
  const [source, setSource] = useState<'system' | 'mic' | 'both'>('system')
  const [title, setTitle] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [showSource, setShowSource] = useState(false)
  const wsRef = useRef<WebSocket | null>(null)

  // WebSocket 实时字幕
  useEffect(() => {
    const ws = connectTranscript(
      (segments: RealtimeSegment[]) => {
        setLiveSegments((prev) => {
          const map = new Map(prev.map((s) => [s.seq, s]))
          segments.forEach((s) => map.set(s.seq, s))
          return Array.from(map.values()).sort((a, b) => a.seq - b.seq)
        })
      },
      () => refreshStatus(),
    )
    wsRef.current = ws
    return () => ws.close()
  }, [setLiveSegments, refreshStatus])

  // 录音中轮询状态
  useEffect(() => {
    if (recording.state !== 'recording') return
    const timer = setInterval(async () => {
      try { setRecording(await listenAPI.getStatus()) } catch { /* 静默 */ }
    }, 500)
    return () => clearInterval(timer)
  }, [recording.state, setRecording])

  const isActive = recording.state === 'recording'
  const isPaused = recording.state === 'paused'
  const isIdle = recording.state === 'idle'

  const handleStart = async () => {
    setBusy(true); setError('')
    try {
      const name = title.trim() || `听力记录 ${new Date().toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })}`
      const res = await listenAPI.startRecording(name, source)
      setRecording(res.status)
      setLiveSegments([])
    } catch (e) {
      setError(e instanceof Error ? e.message : '启动录音失败')
    } finally { setBusy(false) }
  }

  const handlePause = async () => {
    setBusy(true)
    try { setRecording(await listenAPI.pauseRecording()) } catch (e) { setError(String(e)) }
    finally { setBusy(false) }
  }

  const handleResume = async () => {
    setBusy(true)
    try { setRecording(await listenAPI.resumeRecording()) } catch (e) { setError(String(e)) }
    finally { setBusy(false) }
  }

  const handleStop = async () => {
    setBusy(true)
    try {
      const res = await listenAPI.stopRecording()
      setRecording({ state: 'processing', duration_ms: res.duration_ms, level: 0, source, recording_id: res.recording_id })
      wsRef.current?.close()
      navigate(`/transcript/${res.recording_id}`)
    } catch (e) {
      setError(e instanceof Error ? e.message : '结束录音失败')
      setBusy(false)
    }
  }

  return (
    <div className="min-h-[calc(100vh-5rem)] relative">
      {/* 顶部操作栏 */}
      <div className="flex items-center justify-between px-8 md:px-16 py-6">
        <button onClick={() => navigate(-1)} className="flex items-center gap-2 text-text-muted hover:text-white transition-colors text-xs tracking-[0.15em]">
          <ArrowLeft size={16} strokeWidth={1.4} /> BACK
        </button>
        <span className="eyebrow">LISTENING SESSION</span>
        <button onClick={() => setShowSource(!showSource)} className="text-text-muted hover:text-white transition-colors">
          <Settings2 size={17} strokeWidth={1.4} />
        </button>
      </div>

      <div className="max-w-4xl mx-auto px-8 pb-20">
        {/* 输入源选择 */}
        {showSource && isIdle && (
          <div className="glass-panel p-6 mb-10 fade-up">
            <div className="eyebrow mb-5">AUDIO INPUT SOURCE</div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {SOURCES.map((s) => (
                <button key={s.value} onClick={() => setSource(s.value)}
                  className={`p-4 border text-left transition-all ${source === s.value ? 'border-accent bg-white/[0.05]' : 'border-hairline hover:border-hairline-strong'}`}>
                  <s.icon size={18} strokeWidth={1.3} style={{ color: source === s.value ? 'var(--accent)' : 'var(--text-muted)' }} />
                  <div className="mt-3 text-sm tracking-wide">{s.label}</div>
                  <div className="mt-1 text-[10px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>{s.desc}</div>
                </button>
              ))}
            </div>
            <input value={title} onChange={(e) => setTitle(e.target.value)}
              placeholder="为此录音命名（可选）"
              className="w-full mt-5 px-4 py-3 text-sm" />
          </div>
        )}

        {/* 中央状态 */}
        <div className="flex flex-col items-center pt-8 md:pt-16">
          <div className="eyebrow mb-6 fade-up">
            {isIdle ? 'READY TO LISTEN' : isPaused ? 'PAUSED' : 'LISTENING NOW'}
          </div>

          {/* 计时器 */}
          <div className="display-title text-[clamp(3rem,10vw,6rem)] tabular-nums fade-up delay-1"
            style={{ color: isActive ? 'var(--white)' : 'var(--silver)' }}>
            {formatTime(recording.duration_ms)}
          </div>

          <div className={`flex items-center gap-3 mt-4 text-[10px] tracking-[0.28em] fade-up delay-1 ${isActive ? 'text-accent' : 'text-text-muted'}`}>
            <span className={`w-1.5 h-1.5 rounded-full ${isActive ? 'bg-accent breathe' : 'bg-text-muted'}`} />
            {isActive ? 'RECORDING' : isPaused ? 'PAUSED' : isIdle ? 'STANDBY' : 'PROCESSING'}
          </div>

          {/* 波形 */}
          <div className="w-full max-w-2xl mt-12 md:mt-16 fade-up delay-2">
            <AudioWave level={recording.level} active={isActive} />
          </div>

          {/* 音源标签 */}
          <div className="mt-6 text-[10px] tracking-[0.2em]" style={{ color: 'var(--text-muted)' }}>
            INPUT: {source.toUpperCase()} · 16kHz · WAV · LOCAL STORAGE
          </div>

          {/* 控制按钮 */}
          <div className="flex items-center gap-6 mt-14 fade-up delay-3">
            {isIdle && (
              <button onClick={handleStart} disabled={busy} className="btn-cinema px-12 py-5 group">
                <span className="w-2 h-2 rounded-full bg-accent breathe" />
                {busy ? 'STARTING...' : 'START RECORDING · 开始录音'}
              </button>
            )}
            {isActive && (
              <>
                <button onClick={handlePause} disabled={busy} className="btn-cinema">
                  <Pause size={14} /> 暂停
                </button>
                <button onClick={handleStop} disabled={busy} className="btn-cinema border-white/30">
                  <Square size={12} fill="currentColor" /> 结束并转写
                </button>
              </>
            )}
            {isPaused && (
              <>
                <button onClick={handleResume} disabled={busy} className="btn-cinema">
                  <Play size={14} /> 继续
                </button>
                <button onClick={handleStop} disabled={busy} className="btn-cinema border-white/30">
                  <Square size={12} fill="currentColor" /> 结束并转写
                </button>
              </>
            )}
            {recording.state === 'processing' && (
              <div className="text-sm tracking-[0.2em] text-accent">PROCESSING — 正在转写...</div>
            )}
          </div>

          {error && (
            <div className="mt-8 px-6 py-3 border border-red-400/30 text-red-300/80 text-xs tracking-wider">
              {error}
            </div>
          )}

          {/* 实时字幕 */}
          {liveSegments.length > 0 && (
            <div className="w-full max-w-2xl mt-16 fade-up">
              <div className="flex items-center justify-between mb-6">
                <span className="eyebrow">LIVE TRANSCRIPT</span>
                <span className="text-[10px] tracking-[0.15em]" style={{ color: 'var(--text-muted)' }}>
                  {liveSegments.length} SEGMENTS
                </span>
              </div>
              <div className="space-y-4 max-h-64 overflow-y-auto pr-2">
                {liveSegments.slice(-6).map((seg) => (
                  <div key={seg.seq} className="flex gap-5 items-start">
                    <span className="font-display text-sm tabular-nums shrink-0 pt-1" style={{ color: 'var(--text-muted)' }}>
                      {formatTime(seg.start_ms)}
                    </span>
                    <p className="text-sm leading-relaxed" style={{ color: 'var(--silver)' }}>{seg.text_en}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* 导入已有音频（空闲时显示，与实时录音并列） */}
        {isIdle && (
          <div className="mt-24 border-t pt-16" style={{ borderColor: 'var(--hairline)' }}>
            <div className="mb-8">
              <div className="eyebrow mb-3">ALTERNATIVE PATH</div>
              <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
                没有现成的实时音频？直接导入已有文件，同样可以转写。
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <ImportAudio />
              <div className="glass-panel p-6 md:p-8 flex flex-col justify-center fade-up">
                <div className="eyebrow mb-2">PHONE MIC</div>
                <h3 className="text-lg tracking-wide mb-4" style={{ color: 'var(--white)' }}>手机麦克风录音</h3>
                <MicRecorder />
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
