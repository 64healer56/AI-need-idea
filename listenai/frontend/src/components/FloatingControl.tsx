/**
 * 悬浮录音控制条
 * 说明：这是 Web 应用内的悬浮控制（页面内始终可见），不是操作系统级置顶窗口。
 * 真正后台录音由本地 Python 服务进程负责，关闭浏览器也不会中断。
 * 系统级置顶窗口需打包为 Electron/Tauri 桌面壳（见 README 限制说明）。
 */
import { useEffect, useState } from 'react'
import { Minimize2, Pause, Play, Square, Grip } from 'lucide-react'
import { listenAPI, formatTime } from '../api/client'
import { useStore } from '../store/useStore'

export default function FloatingControl() {
  const { recording, setRecording } = useStore()
  const [collapsed, setCollapsed] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (recording.state !== 'recording') return
    const timer = setInterval(async () => {
      try { setRecording(await listenAPI.getStatus()) } catch { /* 静默 */ }
    }, 1000)
    return () => clearInterval(timer)
  }, [recording.state, setRecording])

  const active = recording.state === 'recording' || recording.state === 'paused'

  if (!active) return null

  const action = async (fn: () => Promise<unknown>) => {
    setBusy(true)
    try { setRecording(await fn() as never) } catch { /* 静默 */ }
    finally { setBusy(false) }
  }

  return (
    <div className="fixed bottom-24 md:bottom-8 right-4 md:right-8 z-50 glass-panel shadow-2xl fade-up"
      style={{ borderColor: 'var(--hairline-strong)' }}>
      {collapsed ? (
        <button onClick={() => setCollapsed(false)} className="flex items-center gap-3 px-4 py-3">
          <span className={`w-2 h-2 rounded-full ${recording.state === 'recording' ? 'bg-accent breathe' : 'bg-text-muted'}`} />
          <span className="font-display text-lg tabular-nums" style={{ color: 'var(--white)' }}>{formatTime(recording.duration_ms)}</span>
          <Grip size={13} style={{ color: 'var(--text-muted)' }} />
        </button>
      ) : (
        <div className="p-4 flex items-center gap-4">
          <span className={`w-2.5 h-2.5 rounded-full ${recording.state === 'recording' ? 'bg-accent breathe' : 'bg-text-muted'}`} />
          <div>
            <div className="font-display text-2xl tabular-nums leading-none" style={{ color: 'var(--white)' }}>{formatTime(recording.duration_ms)}</div>
            <div className="text-[9px] tracking-[0.18em] mt-1.5" style={{ color: 'var(--text-muted)' }}>
              {recording.state === 'recording' ? 'RECORDING' : 'PAUSED'}
            </div>
          </div>
          <div className="h-8 w-px" style={{ background: 'var(--hairline)' }} />
          <button disabled={busy} onClick={() => action(recording.state === 'recording' ? listenAPI.pauseRecording : listenAPI.resumeRecording)}
            className="hover:text-white transition-colors" style={{ color: 'var(--silver)' }}>
            {recording.state === 'recording' ? <Pause size={15} /> : <Play size={15} />}
          </button>
          <button disabled={busy} onClick={() => {
            if (busy) return
            setBusy(true)
            listenAPI.stopRecording().then(() => {
              setRecording({ state: 'processing', duration_ms: 0, level: 0, source: null, recording_id: null })
            }).finally(() => setBusy(false))
          }} className="hover:text-white transition-colors" style={{ color: 'var(--silver)' }}>
            <Square size={12} fill="currentColor" />
          </button>
          <button onClick={() => setCollapsed(true)} className="hover:text-white transition-colors" style={{ color: 'var(--text-muted)' }}>
            <Minimize2 size={14} />
          </button>
        </div>
      )}
    </div>
  )
}
