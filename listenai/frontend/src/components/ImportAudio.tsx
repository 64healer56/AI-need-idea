/** 音频文件导入组件 —— 拖拽/点击选择已有音频，上传后自动转写 */
import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { UploadCloud, FileAudio, Loader2, X } from 'lucide-react'
import { listenAPI } from '../api/client'

interface Props {
  variant?: 'panel' | 'inline'
  onDone?: (recordingId: number) => void
}

export default function ImportAudio({ variant = 'panel', onDone }: Props) {
  const navigate = useNavigate()
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const [file, setFile] = useState<File | null>(null)
  const [title, setTitle] = useState('')
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState(0)
  const [phase, setPhase] = useState<'idle' | 'uploading' | 'transcribing'>('idle')
  const [error, setError] = useState('')

  const pick = (f: File | undefined) => {
    if (!f) return
    setError('')
    setFile(f)
    if (!title) setTitle(f.name.replace(/\.[^.]+$/, ''))
  }

  const handleUpload = async () => {
    if (!file || busy) return
    setBusy(true)
    setError('')
    setPhase('uploading')
    setProgress(0)
    try {
      const res = await listenAPI.importAudio(file, title.trim() || undefined, setProgress)
      setPhase('transcribing')
      if (onDone) {
        onDone(res.recording_id)
      } else {
        navigate(`/transcript/${res.recording_id}`)
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : '导入失败')
      setBusy(false)
      setPhase('idle')
    }
  }

  const accept = '.wav,.flac,.ogg,.mp3,.aiff,.aif,audio/*'

  if (variant === 'inline') {
    return (
      <div className="flex flex-col items-center">
        <button
          onClick={() => inputRef.current?.click()}
          disabled={busy}
          className="btn-cinema group"
        >
          <UploadCloud size={15} strokeWidth={1.4} />
          {busy ? `上传中 ${progress}%` : 'IMPORT AUDIO · 导入音频'}
        </button>
        <input ref={inputRef} type="file" accept={accept} className="hidden"
          onChange={(e) => pick(e.target.files?.[0])} />
        {file && !busy && (
          <button onClick={handleUpload} className="mt-4 text-[10px] tracking-[0.2em] hover:underline"
            style={{ color: 'var(--accent)' }}>
            开始转写「{file.name}」→
          </button>
        )}
        {error && <p className="mt-4 text-xs text-red-300/80">{error}</p>}
      </div>
    )
  }

  return (
    <div className="glass-panel p-6 md:p-8 fade-up">
      <div className="flex items-center justify-between mb-6">
        <div>
          <div className="eyebrow mb-2">IMPORT AUDIO</div>
          <h3 className="text-lg tracking-wide" style={{ color: 'var(--white)' }}>导入已有音频</h3>
        </div>
        <FileAudio size={22} strokeWidth={1.2} style={{ color: 'var(--accent)' }} />
      </div>

      <div
        onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => { e.preventDefault(); setDragging(false); pick(e.dataTransfer.files?.[0]) }}
        onClick={() => !busy && inputRef.current?.click()}
        className="border border-dashed py-10 px-6 text-center cursor-pointer transition-colors"
        style={{
          borderColor: dragging ? 'var(--accent)' : 'var(--hairline-strong)',
          background: dragging ? 'rgba(169,185,200,0.06)' : 'transparent',
        }}
      >
        <input ref={inputRef} type="file" accept={accept} className="hidden"
          onChange={(e) => pick(e.target.files?.[0])} />
        <UploadCloud size={26} strokeWidth={1.1} className="mx-auto mb-4" style={{ color: 'var(--accent)' }} />
        <p className="text-sm tracking-wide" style={{ color: 'var(--silver)' }}>
          拖入音频文件，或点击选择
        </p>
        <p className="text-[10px] tracking-[0.15em] mt-3" style={{ color: 'var(--text-muted)' }}>
          WAV · FLAC · OGG · MP3 · AIFF　/　最大 500MB
        </p>
      </div>

      {file && (
        <div className="mt-6 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <FileAudio size={16} strokeWidth={1.3} style={{ color: 'var(--accent)' }} className="shrink-0" />
              <span className="text-sm truncate" style={{ color: 'var(--text-primary)' }}>{file.name}</span>
              <span className="text-[10px] shrink-0" style={{ color: 'var(--text-muted)' }}>
                {(file.size / 1024 / 1024).toFixed(1)} MB
              </span>
            </div>
            {!busy && (
              <button onClick={() => { setFile(null); setTitle('') }} style={{ color: 'var(--text-muted)' }}>
                <X size={14} />
              </button>
            )}
          </div>

          <input value={title} onChange={(e) => setTitle(e.target.value)}
            placeholder="标题（可选，默认用文件名）"
            className="w-full px-4 py-3 text-sm" style={{ color: 'var(--text-primary)' }} />

          {busy && (
            <div>
              <div className="h-px w-full" style={{ background: 'var(--hairline)' }}>
                <div className="h-px transition-all duration-300"
                  style={{ width: `${phase === 'transcribing' ? 100 : progress}%`, background: 'var(--accent)' }} />
              </div>
              <p className="text-[10px] tracking-[0.15em] mt-3 flex items-center gap-2" style={{ color: 'var(--accent)' }}>
                <Loader2 size={11} className="animate-spin" />
                {phase === 'uploading' ? `上传中 ${progress}%` : '上传完成，正在后台转写并跳转...'}
              </p>
            </div>
          )}

          {!busy && (
            <button onClick={handleUpload} className="btn-cinema w-full justify-center">
              <span className="w-1.5 h-1.5 rounded-full bg-accent breathe" />
              开始转写 · TRANSCRIBE
            </button>
          )}

          <p className="text-[10px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
            导入后自动转写英文、生成时间戳并逐句翻译（翻译需配置 LLM）。
            视频请先用剪辑工具提取音频，或直接录系统音频。
          </p>
        </div>
      )}

      {error && (
        <div className="mt-4 px-4 py-3 border border-red-400/30 text-red-300/80 text-xs">
          {error}
        </div>
      )}
    </div>
  )
}
