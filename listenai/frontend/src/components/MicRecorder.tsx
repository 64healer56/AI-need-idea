/** 手机麦克风录音 —— 浏览器录音后转 WAV 上传云端转写（无需电脑） */
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Mic, Square, Loader2 } from 'lucide-react'
import { listenAPI } from '../api/client'

function encodeWav(buffer: AudioBuffer): Blob {
  const numCh = Math.min(buffer.numberOfChannels, 2)
  const sampleRate = buffer.sampleRate
  const length = buffer.length
  const blockAlign = numCh * 2
  const dataSize = length * blockAlign
  const ab = new ArrayBuffer(44 + dataSize)
  const view = new DataView(ab)
  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i))
  }
  writeStr(0, 'RIFF')
  view.setUint32(4, 36 + dataSize, true)
  writeStr(8, 'WAVE')
  writeStr(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, numCh, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * blockAlign, true)
  view.setUint16(32, blockAlign, true)
  view.setUint16(34, 16, true)
  writeStr(36, 'data')
  view.setUint32(40, dataSize, true)
  const channels = Array.from({ length: numCh }, (_, i) => buffer.getChannelData(i))
  let off = 44
  for (let i = 0; i < length; i++) {
    for (let c = 0; c < numCh; c++) {
      const s = Math.max(-1, Math.min(1, channels[c][i]))
      view.setInt16(off, s < 0 ? s * 0x8000 : s * 0x7fff, true)
      off += 2
    }
  }
  return new Blob([ab], { type: 'audio/wav' })
}

export default function MicRecorder({ compact = false }: { compact?: boolean }) {
  const navigate = useNavigate()
  const recorderRef = useRef<MediaRecorder | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const [recording, setRecording] = useState(false)
  const [busy, setBusy] = useState(false)
  const [seconds, setSeconds] = useState(0)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!recording) return
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000)
    return () => clearInterval(timer)
  }, [recording])

  useEffect(() => () => {
    streamRef.current?.getTracks().forEach((t) => t.stop())
  }, [])

  const start = async () => {
    setError('')
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('当前浏览器不支持录音。请使用最新版 Chrome / Safari，并通过 HTTPS 链接打开。')
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      streamRef.current = stream
      chunksRef.current = []
      const mr = new MediaRecorder(stream)
      recorderRef.current = mr
      mr.ondataavailable = (e) => { if (e.data.size > 0) chunksRef.current.push(e.data) }
      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop())
        streamRef.current = null
        setBusy(true)
        setError('')
        try {
          const blob = new Blob(chunksRef.current, { type: mr.mimeType || 'audio/webm' })
          if (!blob.size) throw new Error('没有录到声音')
          const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
          const ctx = new Ctx()
          const decoded = await ctx.decodeAudioData(await blob.arrayBuffer())
          const wav = encodeWav(decoded)
          const file = new File([wav], `mic_${Date.now()}.wav`, { type: 'audio/wav' })
          const title = `手机录音 ${new Date().toLocaleString('zh-CN')}`
          const res = await listenAPI.importAudio(file, title)
          navigate(`/transcript/${res.recording_id}`)
        } catch (e) {
          setError(e instanceof Error ? e.message : '录音上传失败')
        } finally {
          setBusy(false)
          setRecording(false)
          setSeconds(0)
        }
      }
      mr.start()
      setSeconds(0)
      setRecording(true)
    } catch {
      setError('无法使用麦克风。请允许麦克风权限，并确认通过 HTTPS 链接访问。')
    }
  }

  const stop = () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop()
    }
  }

  const label = recording
    ? `录音中 ${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')} · 点击结束`
    : busy ? '上传并转写中…' : compact ? 'PHONE MIC · 手机麦克风录音' : '用手机麦克风录音'

  return (
    <div className="flex flex-col items-center">
      <button onClick={recording ? stop : start} disabled={busy}
        className={compact ? 'btn-cinema group' : 'btn-cinema w-full justify-center'}
        style={recording ? { borderColor: 'var(--accent)', color: 'var(--accent)' } : undefined}>
        {busy ? <Loader2 size={15} className="animate-spin" /> : recording ? <Square size={13} fill="currentColor" /> : <Mic size={15} strokeWidth={1.4} />}
        {label}
      </button>
      {!recording && !busy && !compact && (
        <p className="mt-3 text-[10px] leading-relaxed text-center" style={{ color: 'var(--text-muted)' }}>
          录的是手机麦克风声音，不是手机里播放的系统声音。需要 HTTPS 链接和麦克风权限。
        </p>
      )}
      {error && <p className="mt-3 text-xs text-red-300/80 text-center">{error}</p>}
    </div>
  )
}
