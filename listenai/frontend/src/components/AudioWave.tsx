/** 优雅的音频波形组件 —— 柔和银白线条，克制动态 */
import { useEffect, useRef } from 'react'

interface Props {
  level: number
  active: boolean
  bars?: number
}

export default function AudioWave({ level, active, bars = 48 }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const phaseRef = useRef(0)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const dpr = window.devicePixelRatio || 1
    const width = canvas.clientWidth
    const height = canvas.clientHeight
    canvas.width = width * dpr
    canvas.height = height * dpr
    ctx.scale(dpr, dpr)

    // 从主题变量读取波形颜色，暖色/冷色自动适配
    const css = getComputedStyle(document.documentElement)
    const waveLow = css.getPropertyValue('--wave-low').trim() || 'rgba(197, 203, 209, 0.15)'
    const waveMid = css.getPropertyValue('--wave-mid').trim() || 'rgba(244, 245, 246, 0.85)'

    let raf = 0
    const draw = () => {
      ctx.clearRect(0, 0, width, height)
      phaseRef.current += active ? 0.035 : 0.008

      const centerY = height / 2
      const gap = width / bars
      const baseAmp = active ? Math.max(6, Math.min(28, level * 120)) : 4

      for (let i = 0; i < bars; i++) {
        const x = i * gap + gap / 2
        const wave = Math.sin(i * 0.28 + phaseRef.current) * Math.sin(i * 0.07 + phaseRef.current * 0.6)
        const envelope = Math.sin((i / bars) * Math.PI) // 中间高两边低
        const amp = active ? Math.max(2, baseAmp * envelope * (0.5 + wave * 0.5)) : 3 * envelope

        const gradient = ctx.createLinearGradient(0, centerY - amp, 0, centerY + amp)
        gradient.addColorStop(0, waveLow)
        gradient.addColorStop(0.5, waveMid)
        gradient.addColorStop(1, waveLow)

        ctx.strokeStyle = gradient
        ctx.lineWidth = 1.2
        ctx.lineCap = 'round'
        ctx.beginPath()
        ctx.moveTo(x, centerY - amp)
        ctx.lineTo(x, centerY + amp)
        ctx.stroke()
      }
      raf = requestAnimationFrame(draw)
    }
    draw()
    return () => cancelAnimationFrame(raf)
  }, [level, active, bars])

  return <canvas ref={canvasRef} className="w-full h-24 md:h-32" />
}
