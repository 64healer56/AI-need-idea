/** ListenAI 前后端共享类型定义 */

export interface APIResponse<T> {
  code: number
  data: T
  message: string
}

export interface UserInfo {
  id: number
  username: string
  display_name: string
  llm_configured: boolean
  llm_model: string | null
  llm_base_url: string | null
  created_at: string | null
}

export interface FeedbackStats {
  recordings: number
  completed_recordings: number
  audio_minutes: number
  segments: number
  favorite_segments: number
  words: number
  mastered_words: number
  practices: number
  books: number
  chapters: number
  completed_chapters: number
  book_practices: number
  correct_book_practices: number
  llm_configured: boolean
  llm_model: string | null
}

export interface Recording {
  id: number
  title: string
  source: 'mic' | 'system' | 'both'
  status: 'recording' | 'paused' | 'processing' | 'completed' | 'failed'
  started_at: string | null
  ended_at: string | null
  duration_ms: number
  segment_count: number
  progress?: number
  error_message?: string | null
  translation_status: 'pending' | 'done' | 'failed'
  summary: string | null
  audio_path?: string | null
  segments?: Segment[]
}

export interface Segment {
  id: number
  seq: number
  start_ms: number
  end_ms: number
  text_en: string
  text_zh: string | null
  speaker: string | null
  is_favorite: boolean
}

export interface Word {
  id: number
  word: string
  phonetic: string | null
  pos: string | null
  meaning: string | null
  example: string | null
  context: string | null
  frequency: number
  recording_id: number | null
  mastered: boolean
}

export interface RecordingStatus {
  state: 'idle' | 'recording' | 'paused' | 'processing'
  duration_ms: number
  level: number
  source: string | null
  recording_id: number | null
}

export interface RealtimeSegment {
  seq: number
  start_ms: number
  end_ms: number
  text_en: string
  speaker?: string | null
}

export interface Settings {
  theme?: string
  font_size?: number
  subtitle_mode?: 'bilingual' | 'en_only'
  auto_scroll?: boolean
  whisper_model?: string
  system_info?: {
    llm_available: boolean
    llm_model: string | null
    llm_source?: 'user' | 'global' | 'none'
    whisper_model: string
    platform: string
    asr_presets?: Record<string, {
      label: string
      model: string
      beam_size: number
      word_timestamps: boolean
    }>
  }
  [key: string]: unknown
}

export interface Practice {
  id: number
  type: 'choice' | 'blank' | 'dictation'
  question: string
  options: string | null
  answer: string
  explanation: string | null
  segment_id: number | null
}

/** 书本（语法解析依据） */
export interface Book {
  id: number
  title: string
  author: string | null
  description: string | null
  total_chapters: number
  completed_chapters: number
  progress: number
  created_at: string | null
  chapters?: BookChapter[]
  practices?: BookPractice[]
}

export interface BookChapter {
  id: number
  book_id: number
  seq: number
  title: string
  status: 'pending' | 'analyzing' | 'completed'
  practice_count: number
  has_analysis: boolean
  content?: string
  analysis?: BookAnalysis | null
}

export interface BookAnalysis {
  summary?: string
  grammar_points?: { point: string; example: string; explanation: string }[]
  long_sentences?: { sentence: string; structure: string; translation: string }[]
  expressions?: { expression: string; meaning: string; example: string }[]
}

export interface BookPractice {
  id: number
  book_id: number
  chapter_id: number
  type: 'choice' | 'blank'
  question: string
  options: string[]
  answer: string
  explanation: string | null
  user_answer: string | null
  is_correct: boolean | null
}
