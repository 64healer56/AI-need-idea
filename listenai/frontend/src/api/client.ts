/** ListenAI API 客户端 */
import axios from 'axios'
import type {
  APIResponse, Recording, RecordingStatus, Segment, Word,
  Settings, RealtimeSegment, Practice, Book, BookPractice, UserInfo, FeedbackStats
} from '../types'

const api = axios.create({
  baseURL: '/api',
  timeout: 60000,
})

export const TOKEN_KEY = 'listenai_token'

export const getToken = () => localStorage.getItem(TOKEN_KEY) || ''
export const setToken = (token: string) => localStorage.setItem(TOKEN_KEY, token)
export const clearToken = () => localStorage.removeItem(TOKEN_KEY)

// 每个请求自动带上当前用户的 token
api.interceptors.request.use((config) => {
  const token = getToken()
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

// 把浏览器笼统的 "Network Error" 换成可操作的提示；401 跳登录
api.interceptors.response.use(
  (res) => res,
  (error) => {
    if (error.response?.status === 401) {
      clearToken()
      if (location.pathname !== '/login') {
        location.href = '/login'
      }
      error.message = '登录已过期，请重新登录'
    } else if (error.code === 'ERR_NETWORK' || error.message === 'Network Error') {
      error.message = '无法连接后端服务。请先运行 scripts/start_backend.bat，并确认终端窗口保持打开。'
    } else if (error.code === 'ECONNABORTED') {
      error.message = '请求超时。请稍后重试，或到「我的」把转写档位调为「极速」。'
    }
    return Promise.reject(error)
  },
)

// 统一解包
async function unwrap<T>(promise: Promise<{ data: APIResponse<T> }>): Promise<T> {
  const res = await promise
  if (res.data.code !== 0) throw new Error(res.data.message || '请求失败')
  return res.data.data
}

export const listenAPI = {
  health: () => api.get('/health').then(r => r.data),

  // 用户账号
  register: (username: string, password: string, displayName?: string) =>
    unwrap<{ token: string; user: UserInfo }>(
      api.post('/auth/register', { username, password, display_name: displayName })
    ),
  login: (username: string, password: string) =>
    unwrap<{ token: string; user: UserInfo }>(api.post('/auth/login', { username, password })),
  me: () => unwrap<UserInfo>(api.get('/auth/me')),
  updateLLM: (data: { llm_base_url?: string; llm_api_key?: string; llm_model?: string }) =>
    unwrap<UserInfo>(api.patch('/auth/llm', data)),

  // 录音控制
  startRecording: (title: string, source: 'mic' | 'system' | 'both') =>
    unwrap<{ recording_id: number; status: RecordingStatus }>(
      api.post('/recording/start', { title, source })
    ),
  pauseRecording: () => unwrap<RecordingStatus>(api.post('/recording/pause')),
  resumeRecording: () => unwrap<RecordingStatus>(api.post('/recording/resume')),
  stopRecording: () => unwrap<{ recording_id: number; duration_ms: number; audio_path: string }>(
    api.post('/recording/stop')
  ),
  getStatus: () => unwrap<RecordingStatus>(api.get('/recording/status')),

  // 音频文件导入转写
  importAudio: (
    file: File,
    title: string | undefined,
    onProgress?: (percent: number) => void,
  ) => unwrap<{
    recording_id: number
    duration_ms: number
    sample_rate: number
    channels: number
    title: string
  }>(
    api.post('/import/audio',
      (() => {
        const form = new FormData()
        form.append('file', file)
        if (title) form.append('title', title)
        return form
      })(),
      {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 600000, // 大文件上传放宽超时
        onUploadProgress: (e) => {
          if (onProgress && e.total) onProgress(Math.round((e.loaded / e.total) * 100))
        },
      }
    )
  ),

  // 历史记录
  listRecordings: (q = '') => unwrap<Recording[]>(api.get('/recordings', { params: { q } })),
  getRecording: (id: number) => unwrap<Recording>(api.get(`/recordings/${id}`)),
  renameRecording: (id: number, title: string) =>
    unwrap<Recording>(api.patch(`/recordings/${id}`, { title })),
  deleteRecording: (id: number) => unwrap<null>(api.delete(`/recordings/${id}`)),
  updateSegment: (recId: number, segId: number, data: { text_zh?: string; is_favorite?: boolean }) =>
    unwrap<Segment>(api.patch(`/recordings/${recId}/segments/${segId}`, null, { params: data })),
  retranslate: (id: number) => unwrap<null>(api.post(`/recordings/${id}/retranslate`)),
  reprocess: (id: number) => unwrap<null>(api.post(`/recordings/${id}/reprocess`)),
  audioUrl: (id: number) => `/api/recordings/${id}/audio?token=${encodeURIComponent(getToken())}`,

  // 学习
  analyze: (id: number) => unwrap<{
    vocabulary: Word[]
    sentence_analysis: unknown
    summary: string | { error: string }
  }>(api.post(`/learning/analyze/${id}`)),
  generatePractice: (id: number) => unwrap<Practice[]>(api.post(`/learning/practice/${id}`)),
  listPractices: (id: number) => unwrap<Practice[]>(api.get(`/learning/practices/${id}`)),
  listWords: () => unwrap<Word[]>(api.get('/words')),
  updateWord: (id: number, data: { mastered?: boolean; meaning?: string }) =>
    unwrap<Word>(api.patch(`/words/${id}`, data)),
  explainWord: (term: string, context = '', forceAi = false) =>
    unwrap<{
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
    }>(
      api.post('/words/explain', null, { params: { term, context, force_ai: forceAi } })
    ),

  // 书本（语法解析依据）
  listBooks: () => unwrap<Book[]>(api.get('/books')),
  createBook: (data: { title: string; author?: string; description?: string; chapters: { title: string; content: string }[] }) =>
    unwrap<Book>(api.post('/books', data)),
  getBook: (id: number) => unwrap<Book>(api.get(`/books/${id}`)),
  deleteBook: (id: number) => unwrap<null>(api.delete(`/books/${id}`)),
  addBookChapter: (bookId: number, chapters: { title: string; content: string }[]) =>
    unwrap<Book>(api.post(`/books/${bookId}/chapters`, { title: '', chapters })),
  updateBookChapter: (bookId: number, chapterId: number, data: { title?: string; content?: string; status?: string }) =>
    unwrap<unknown>(api.patch(`/books/${bookId}/chapters/${chapterId}`, data)),
  deleteBookChapter: (bookId: number, chapterId: number) =>
    unwrap<null>(api.delete(`/books/${bookId}/chapters/${chapterId}`)),
  analyzeBookChapter: (bookId: number, chapterId: number) =>
    unwrap<unknown>(api.post(`/books/${bookId}/chapters/${chapterId}/analyze`)),
  generateBookPractice: (bookId: number, chapterId: number) =>
    unwrap<BookPractice[]>(api.post(`/books/${bookId}/chapters/${chapterId}/practice`)),
  answerBookPractice: (bookId: number, practiceId: number, answer: string) =>
    unwrap<{ correct: boolean; answer: string; explanation: string | null }>(
      api.post(`/books/${bookId}/practices/${practiceId}/answer`, { answer })
    ),
  toggleChapterComplete: (bookId: number, chapterId: number) =>
    unwrap<Book>(api.post(`/books/${bookId}/chapters/${chapterId}/complete`)),
  grammarBreakdown: (recId: number) =>
    unwrap<{
      analyses?: { seq: number; sentence: string; structure: string; explanation: string; expressions: string[] }[]
      error?: string
    }>(api.post(`/learning/grammar/${recId}`)),

  // 反馈导出（仅聚合统计，不含原文和密钥）
  feedbackStats: () => unwrap<FeedbackStats>(api.get('/feedback/stats')),

  // 设置
  getSettings: () => unwrap<Settings>(api.get('/settings')),
  updateSetting: (key: string, value: unknown) =>
    unwrap<Record<string, unknown>>(api.put('/settings', { key, value })),
}

/** 实时字幕 WebSocket 连接 */
export function connectTranscript(
  onSegments: (segments: RealtimeSegment[]) => void,
  onDone?: (recordingId: number) => void,
): WebSocket {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
  const ws = new WebSocket(`${protocol}//${window.location.host}/ws/transcript?token=${encodeURIComponent(getToken())}`)
  ws.onmessage = (event) => {
    try {
      const msg = JSON.parse(event.data)
      if (msg.type === 'segments') onSegments(msg.segments)
      if (msg.type === 'processing_done') onDone?.(msg.recording_id)
    } catch {
      // 忽略非 JSON 消息
    }
  }
  return ws
}

/** 毫秒转时钟 MM:SS */
export function formatTime(ms: number): string {
  const total = Math.floor(ms / 1000)
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

/** 毫秒转 SRT 时间 */
export function formatSRT(ms: number): string {
  const h = Math.floor(ms / 3600000)
  const m = Math.floor((ms % 3600000) / 60000)
  const s = Math.floor((ms % 60000) / 1000)
  const milli = Math.floor(ms % 1000)
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(milli).padStart(3, '0')}`
}
