/** 全局状态管理 */
import { create } from 'zustand'
import type { RecordingStatus, Settings, RealtimeSegment, Recording } from '../types'
import { listenAPI } from '../api/client'

interface AppState {
  // 录音状态
  recording: RecordingStatus
  currentRecordingId: number | null
  liveSegments: RealtimeSegment[]
  setRecording: (s: RecordingStatus) => void
  setLiveSegments: (s: RealtimeSegment[] | ((prev: RealtimeSegment[]) => RealtimeSegment[])) => void
  refreshStatus: () => Promise<void>

  // 设置
  settings: Settings
  loadSettings: () => Promise<void>
  updateSetting: (key: string, value: unknown) => Promise<void>

  // 当前查看的录音
  activeRecording: Recording | null
  setActiveRecording: (r: Recording | null) => void
}

/** 主题名称规范化：兼容旧的 dark/light 值 */
const normalizeTheme = (t: unknown): 'cinematic' | 'warm' =>
  t === 'warm' || t === 'light' ? 'warm' : 'cinematic'

/** 页面加载时尽早应用已保存的主题，避免闪烁 */
const savedTheme = normalizeTheme(
  typeof localStorage !== 'undefined' ? localStorage.getItem('listenai_theme') : null
)
if (typeof document !== 'undefined') {
  document.documentElement.setAttribute('data-theme', savedTheme)
}

export const useStore = create<AppState>((set) => ({
  recording: {
    state: 'idle', duration_ms: 0, level: 0, source: null, recording_id: null,
  },
  currentRecordingId: null,
  liveSegments: [],
  setRecording: (s) => set({ recording: s, currentRecordingId: s.recording_id }),
  setLiveSegments: (s) => set((state) => ({
    liveSegments: typeof s === 'function' ? s(state.liveSegments) : s,
  })),
  refreshStatus: async () => {
    try {
      const status = await listenAPI.getStatus()
      set({ recording: status, currentRecordingId: status.recording_id })
    } catch {
      // 后端未启动时静默（悬浮窗/首页会显示离线状态）
    }
  },

  settings: { theme: savedTheme },
  loadSettings: async () => {
    try {
      const settings = await listenAPI.getSettings()
      // 本地偏好优先（用户切换后刷新应保持）；无本地值时才用后端
      const localTheme = localStorage.getItem('listenai_theme')
      const theme = localTheme
        ? normalizeTheme(localTheme)
        : settings.theme ? normalizeTheme(settings.theme) : 'cinematic'
      set({ settings: { ...settings, theme } })
      document.documentElement.setAttribute('data-theme', theme)
      localStorage.setItem('listenai_theme', theme)
    } catch {
      document.documentElement.setAttribute('data-theme', savedTheme)
    }
  },
  updateSetting: async (key, value) => {
    if (key === 'theme') {
      const theme = normalizeTheme(value)
      document.documentElement.setAttribute('data-theme', theme)
      localStorage.setItem('listenai_theme', theme)
      value = theme
    }
    try {
      await listenAPI.updateSetting(key, value)
      set((state) => ({ settings: { ...state.settings, [key]: value } }))
    } catch {
      // 本地乐观更新
      set((state) => ({ settings: { ...state.settings, [key]: value } }))
    }
  },

  activeRecording: null,
  setActiveRecording: (r) => set({ activeRecording: r }),
}))
