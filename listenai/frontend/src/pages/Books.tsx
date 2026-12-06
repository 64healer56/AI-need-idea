/** 书本中心 —— 以书本为依据的 AI 辅助学习，含完成度进度条与习题练习 */
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  BookOpen, Plus, Trash2, Loader2, Sparkles, Check, Circle, ChevronDown,
  ListChecks, FileText, AlignLeft, Languages, X, ArrowLeft,
} from 'lucide-react'
import { listenAPI } from '../api/client'
import type { Book, BookChapter, BookPractice, BookAnalysis } from '../types'

interface ChapterDraft { title: string; content: string }

export default function Books() {
  const [books, setBooks] = useState<Book[]>([])
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [book, setBook] = useState<Book | null>(null)
  const [loading, setLoading] = useState(false)
  const [showCreate, setShowCreate] = useState(false)
  const [adding, setAdding] = useState(false)
  const [toast, setToast] = useState('')

  // 新建书本表单
  const [newTitle, setNewTitle] = useState('')
  const [newAuthor, setNewAuthor] = useState('')
  const [newDesc, setNewDesc] = useState('')
  const [drafts, setDrafts] = useState<ChapterDraft[]>([{ title: '', content: '' }])
  // 追加章节
  const [showAddChapter, setShowAddChapter] = useState(false)
  const [chapterDraft, setChapterDraft] = useState<ChapterDraft>({ title: '', content: '' })

  const notify = (msg: string) => { setToast(msg); window.setTimeout(() => setToast(''), 3200) }

  const loadBooks = () => {
    listenAPI.listBooks().then((list) => {
      setBooks(list)
      setSelectedId((cur) => cur ?? list[0]?.id ?? null)
    }).catch(() => {})
  }

  useEffect(() => { loadBooks() }, [])

  const loadBook = (id: number) => {
    setLoading(true)
    listenAPI.getBook(id).then((b) => {
      setBook(b)
      setBooks((prev) => prev.map((x) => x.id === b.id ? b : x))
    }).catch(() => {}).finally(() => setLoading(false))
  }

  useEffect(() => { if (selectedId) loadBook(selectedId) }, [selectedId])

  const handleCreate = async () => {
    if (!newTitle.trim()) { notify('请填写书名'); return }
    const chapters = drafts.filter((d) => d.content.trim() || d.title.trim())
    setAdding(true)
    try {
      const created = await listenAPI.createBook({
        title: newTitle.trim(), author: newAuthor.trim() || undefined,
        description: newDesc.trim() || undefined,
        chapters: chapters.map((d) => ({ title: d.title.trim() || `第 ${drafts.indexOf(d) + 1} 节`, content: d.content.trim() })),
      })
      setShowCreate(false)
      setNewTitle(''); setNewAuthor(''); setNewDesc(''); setDrafts([{ title: '', content: '' }])
      await loadBooks()
      setSelectedId(created.id)
      notify('书本已添加')
    } catch (e) { notify(e instanceof Error ? e.message : '添加失败') }
    finally { setAdding(false) }
  }

  const handleAddChapter = async () => {
    if (!selectedId || !chapterDraft.content.trim()) { notify('请填写章节正文'); return }
    try {
      await listenAPI.addBookChapter(selectedId, [{
        title: chapterDraft.title.trim() || `第 ${(book?.total_chapters || 0) + 1} 节`,
        content: chapterDraft.content.trim(),
      }])
      setChapterDraft({ title: '', content: '' })
      setShowAddChapter(false)
      loadBook(selectedId); loadBooks()
      notify('章节已添加')
    } catch (e) { notify(e instanceof Error ? e.message : '添加失败') }
  }

  const handleDeleteBook = async () => {
    if (!selectedId) return
    if (!window.confirm('确定删除这本书及全部章节、习题？')) return
    await listenAPI.deleteBook(selectedId)
    setBook(null); setSelectedId(null)
    loadBooks(); notify('书本已删除')
  }

  const handleDeleteChapter = async (chapterId: number) => {
    if (!selectedId || !window.confirm('删除这一节？')) return
    await listenAPI.deleteBookChapter(selectedId, chapterId)
    loadBook(selectedId); loadBooks()
  }

  const handleToggleComplete = async (chapterId: number) => {
    if (!selectedId) return
    const updated = await listenAPI.toggleChapterComplete(selectedId, chapterId)
    setBook(updated); setBooks((prev) => prev.map((x) => x.id === updated.id ? updated : x))
  }

  const handleCreateBookUI = () => setShowCreate(true)

  return (
    <div className="px-6 md:px-16 pb-20 fade-in">
      <div className="max-w-6xl mx-auto">
        {/* 标题 */}
        <div className="py-12 md:py-16 border-b flex flex-wrap items-end justify-between gap-6" style={{ borderColor: 'var(--hairline)' }}>
          <div>
            <div className="eyebrow mb-4">AI LEARNING FROM YOUR BOOKS</div>
            <h1 className="display-title text-4xl md:text-6xl" style={{ color: 'var(--white)' }}>书本精读</h1>
            <p className="text-xs mt-4 max-w-lg leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              添加书本与章节，以原文为唯一依据由 AI 拆解长难句、语法与口语表达，并生成针对性练习。
            </p>
          </div>
          <button onClick={handleCreateBookUI} className="btn-cinema">
            <Plus size={14} /> 添加书本
          </button>
        </div>

        {/* 新建书本面板 */}
        {showCreate && (
          <section className="glass-panel p-6 md:p-8 mt-8 fade-up">
            <div className="flex items-center justify-between mb-6">
              <div className="eyebrow">NEW BOOK · 添加书本</div>
              <button onClick={() => setShowCreate(false)} style={{ color: 'var(--text-muted)' }}><X size={16} /></button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <input value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder="书名 *" className="w-full px-4 py-3 text-sm" style={{ color: 'var(--text-primary)' }} />
              <input value={newAuthor} onChange={(e) => setNewAuthor(e.target.value)} placeholder="作者（可选）" className="w-full px-4 py-3 text-sm" style={{ color: 'var(--text-primary)' }} />
            </div>
            <input value={newDesc} onChange={(e) => setNewDesc(e.target.value)} placeholder="简介（可选）" className="w-full px-4 py-3 text-sm mt-4" style={{ color: 'var(--text-primary)' }} />

            <div className="mt-6 space-y-4">
              <div className="eyebrow">CHAPTERS · 章节（可先跳过，之后再加）</div>
              {drafts.map((d, i) => (
                <div key={i} className="border p-4" style={{ borderColor: 'var(--hairline)' }}>
                  <input value={d.title} onChange={(e) => setDrafts((prev) => prev.map((x, idx) => idx === i ? { ...x, title: e.target.value } : x))}
                    placeholder={`第 ${i + 1} 节 标题`} className="w-full px-2 py-2 text-sm mb-2" style={{ color: 'var(--text-primary)' }} />
                  <textarea value={d.content} onChange={(e) => setDrafts((prev) => prev.map((x, idx) => idx === i ? { ...x, content: e.target.value } : x))}
                    placeholder="粘贴本节英文原文（AI 将严格依据此内容分析）" rows={4}
                    className="w-full px-2 py-2 text-sm" style={{ color: 'var(--text-primary)' }} />
                </div>
              ))}
              <button onClick={() => setDrafts((prev) => [...prev, { title: '', content: '' }])}
                className="text-[10px] tracking-[0.15em] hover:underline" style={{ color: 'var(--accent)' }}>
                + 再加一节
              </button>
            </div>
            <button onClick={handleCreate} disabled={adding} className="btn-cinema mt-8 w-full justify-center">
              {adding ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
              {adding ? '保存中...' : '保存书本'}
            </button>
          </section>
        )}

        {books.length === 0 && !showCreate ? (
          <div className="py-32 text-center">
            <BookOpen size={34} strokeWidth={1} className="mx-auto mb-6" style={{ color: 'var(--text-muted)' }} />
            <p className="display-title text-3xl italic mb-4" style={{ color: 'var(--text-muted)' }}>No books yet</p>
            <p className="text-xs tracking-wider mb-8" style={{ color: 'var(--text-muted)' }}>添加一本英语书，开始以原文为依据的精读。</p>
            <button onClick={handleCreateBookUI} className="btn-cinema mx-auto">添加第一本书</button>
          </div>
        ) : books.length > 0 && (
          <div className="grid grid-cols-1 lg:grid-cols-[280px_1fr] gap-8 mt-10">
            {/* 书本列表 */}
            <aside>
              <div className="eyebrow mb-5">BOOK SHELF · 我的书本</div>
              <div className="space-y-2">
                {books.map((b) => (
                  <button key={b.id} onClick={() => setSelectedId(b.id)}
                    className="w-full text-left p-4 border transition-colors"
                    style={{
                      borderColor: selectedId === b.id ? 'var(--accent)' : 'var(--hairline)',
                      background: selectedId === b.id ? 'var(--glass-light)' : 'transparent',
                    }}>
                    <div className="text-sm truncate" style={{ color: 'var(--white)' }}>{b.title}</div>
                    <div className="text-[10px] mt-1" style={{ color: 'var(--text-muted)' }}>{b.author || '—'} · {b.total_chapters} 节</div>
                    <div className="h-px w-full mt-3" style={{ background: 'var(--hairline)' }}>
                      <div className="h-px" style={{ width: `${b.progress}%`, background: 'var(--accent)' }} />
                    </div>
                    <div className="text-[9px] tracking-wider mt-2" style={{ color: 'var(--text-muted)' }}>{b.progress}% 完成</div>
                  </button>
                ))}
              </div>
            </aside>

            {/* 书本详情 */}
            <div>
              {loading ? (
                <div className="py-32 flex justify-center"><Loader2 size={22} className="animate-spin text-accent" /></div>
              ) : book ? (
                <>
                  {/* 进度条卡片 —— 参考截图：已完成 X/Y 节 + 百分比 + 分节节点 */}
                  <div className="glass-panel p-6 md:p-8">
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0">
                        <h2 className="display-title text-2xl md:text-3xl truncate" style={{ color: 'var(--white)' }}>{book.title}</h2>
                        {book.author && <div className="text-[11px] mt-2" style={{ color: 'var(--text-muted)' }}>{book.author}</div>}
                      </div>
                      <button onClick={handleDeleteBook} title="删除书本" style={{ color: 'var(--text-muted)' }}><Trash2 size={15} /></button>
                    </div>

                    <div className="flex items-end justify-between mt-8">
                      <span className="text-xs tracking-wider" style={{ color: 'var(--text-secondary)' }}>
                        已完成 {book.completed_chapters} / {book.total_chapters} 节
                      </span>
                      <span className="display-title text-3xl" style={{ color: 'var(--accent)' }}>{book.progress}%</span>
                    </div>
                    <div className="h-2 w-full mt-3 overflow-hidden rounded-full" style={{ background: 'var(--hairline)' }}>
                      <div className="h-full rounded-full transition-all duration-500"
                        style={{ width: `${book.progress}%`, background: 'var(--accent)' }} />
                    </div>

                    {/* 分节节点 */}
                    {book.chapters && book.chapters.length > 0 && (
                      <div className="flex flex-wrap gap-3 mt-6">
                        {book.chapters.map((ch, i) => {
                          const done = ch.status === 'completed'
                          const current = !done && book.chapters!.slice(0, i).every((c) => c.status === 'completed')
                          return (
                            <button key={ch.id} onClick={() => handleToggleComplete(ch.id)}
                              className="flex flex-col items-center gap-2 group" title="点击切换完成状态">
                              <span className="w-8 h-8 rounded-full flex items-center justify-center text-xs border transition-colors"
                                style={{
                                  background: done ? 'var(--accent)' : current ? 'var(--glass-light)' : 'transparent',
                                  borderColor: done || current ? 'var(--accent)' : 'var(--hairline-strong)',
                                  color: done ? 'var(--bg-base)' : 'var(--text-secondary)',
                                }}>
                                {done ? <Check size={15} /> : i + 1}
                              </span>
                              <span className="text-[9px] tracking-wider max-w-[72px] truncate" style={{ color: current ? 'var(--accent)' : 'var(--text-muted)' }}>
                                {ch.title}
                              </span>
                            </button>
                          )
                        })}
                      </div>
                    )}
                  </div>

                  {/* 章节列表 */}
                  <div className="mt-10">
                    <div className="flex items-center justify-between mb-5">
                      <div className="eyebrow">CHAPTERS · 章节精读</div>
                      <button onClick={() => setShowAddChapter(!showAddChapter)}
                        className="flex items-center gap-2 text-[10px] tracking-[0.15em] hover:underline" style={{ color: 'var(--accent)' }}>
                        <Plus size={12} /> 添加章节
                      </button>
                    </div>

                    {showAddChapter && (
                      <div className="glass-panel p-5 mb-6">
                        <input value={chapterDraft.title} onChange={(e) => setChapterDraft({ ...chapterDraft, title: e.target.value })}
                          placeholder="章节标题" className="w-full px-3 py-2 text-sm mb-3" style={{ color: 'var(--text-primary)' }} />
                        <textarea value={chapterDraft.content} onChange={(e) => setChapterDraft({ ...chapterDraft, content: e.target.value })}
                          placeholder="粘贴本节英文原文" rows={5} className="w-full px-3 py-2 text-sm" style={{ color: 'var(--text-primary)' }} />
                        <div className="flex gap-3 mt-4">
                          <button onClick={handleAddChapter} className="btn-cinema py-2"><Check size={13} /> 保存章节</button>
                          <button onClick={() => setShowAddChapter(false)} className="text-[10px] tracking-wider" style={{ color: 'var(--text-muted)' }}>取消</button>
                        </div>
                      </div>
                    )}

                    {book.chapters?.map((ch) => (
                      <ChapterCard key={ch.id} bookId={book.id} chapter={ch}
                        practices={(book.practices || []).filter((p) => p.chapter_id === ch.id)}
                        onChanged={() => { loadBook(book.id); loadBooks() }}
                        onDelete={() => handleDeleteChapter(ch.id)}
                        onToggleComplete={() => handleToggleComplete(ch.id)}
                        notify={notify} />
                    ))}
                  </div>

                  <div className="mt-12">
                    <Link to="/learn" className="flex items-center gap-2 text-[10px] tracking-[0.15em] hover:underline" style={{ color: 'var(--text-muted)' }}>
                      <ArrowLeft size={12} /> 返回学习页
                    </Link>
                  </div>
                </>
              ) : (
                <div className="py-32 text-center text-xs" style={{ color: 'var(--text-muted)' }}>选择一本书籍</div>
              )}
            </div>
          </div>
        )}
      </div>

      {toast && (
        <div className="fixed bottom-24 md:bottom-8 left-1/2 -translate-x-1/2 z-50 px-6 py-3 border text-xs"
          style={{ background: 'var(--bg-elevated, var(--bg-base))', borderColor: 'var(--accent)', color: 'var(--text-primary)' }}>
          {toast}
        </div>
      )}
    </div>
  )
}

/** 单个章节卡片：原文 + AI 拆解 + 习题 */
function ChapterCard({ bookId, chapter, practices, onChanged, onDelete, onToggleComplete, notify }: {
  bookId: number
  chapter: BookChapter
  practices: BookPractice[]
  onChanged: () => void
  onDelete: () => void
  onToggleComplete: () => void
  notify: (msg: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [tab, setTab] = useState<'analysis' | 'practice'>('analysis')
  const [busy, setBusy] = useState<'analyze' | 'practice' | null>(null)

  const runAnalyze = async () => {
    setBusy('analyze')
    try { await listenAPI.analyzeBookChapter(bookId, chapter.id); onChanged(); notify('AI 拆解完成') }
    catch (e) { notify(e instanceof Error ? e.message : '拆解失败') }
    finally { setBusy(null) }
  }
  const runPractice = async () => {
    setBusy('practice')
    try { await listenAPI.generateBookPractice(bookId, chapter.id); onChanged(); notify('习题已生成') }
    catch (e) { notify(e instanceof Error ? e.message : '生成失败') }
    finally { setBusy(null) }
  }
  const answer = async (p: BookPractice, value: string) => {
    try {
      const res = await listenAPI.answerBookPractice(bookId, p.id, value)
      notify(res.correct ? '✓ 回答正确' : `✗ 正确答案：${res.answer}`)
      onChanged()
    } catch (e) { notify(e instanceof Error ? e.message : '提交失败') }
  }

  const analysis: BookAnalysis | null = chapter.analysis || null

  return (
    <div className="border mb-3" style={{ borderColor: 'var(--hairline)' }}>
      <div className="flex items-center justify-between p-5 cursor-pointer hover:bg-white/[0.02]" onClick={() => setOpen(!open)}>
        <div className="flex items-center gap-4 min-w-0">
          <span className="font-display text-lg w-6" style={{ color: 'var(--accent)' }}>{String(chapter.seq + 1).padStart(2, '0')}</span>
          <div className="min-w-0">
            <div className="text-sm truncate" style={{ color: 'var(--white)' }}>{chapter.title}</div>
            <div className="flex items-center gap-3 text-[9px] tracking-wider mt-1" style={{ color: 'var(--text-muted)' }}>
              <span>{chapter.status === 'completed' ? '已完成' : chapter.status === 'analyzing' ? '已分析' : '待学习'}</span>
              <span>·</span><span>{chapter.practice_count} 题</span>
              {chapter.has_analysis && <><span>·</span><span>有拆解</span></>}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-3" onClick={(e) => e.stopPropagation()}>
          <button onClick={onToggleComplete} title="标记完成"
            className="w-7 h-7 rounded-full border flex items-center justify-center"
            style={{
              borderColor: chapter.status === 'completed' ? 'var(--accent)' : 'var(--hairline-strong)',
              background: chapter.status === 'completed' ? 'var(--accent)' : 'transparent',
              color: chapter.status === 'completed' ? 'var(--bg-base)' : 'var(--text-muted)',
            }}>
            {chapter.status === 'completed' ? <Check size={14} /> : <Circle size={13} />}
          </button>
          <button onClick={onDelete} title="删除章节" style={{ color: 'var(--text-muted)' }}><Trash2 size={14} /></button>
          <ChevronDown size={15} style={{ color: 'var(--text-muted)', transform: open ? 'rotate(180deg)' : undefined }} />
        </div>
      </div>

      {open && (
        <div className="px-5 pb-6 border-t" style={{ borderColor: 'var(--hairline)' }}>
          {/* 原文 */}
          {chapter.content && (
            <div className="mt-5">
              <div className="eyebrow mb-3 flex items-center gap-2"><FileText size={12} /> ORIGINAL TEXT · 原文</div>
              <p className="text-sm leading-loose whitespace-pre-wrap" style={{ color: 'var(--text-secondary)' }}>{chapter.content}</p>
            </div>
          )}

          {/* 操作 */}
          <div className="flex flex-wrap gap-3 mt-6">
            <button onClick={runAnalyze} disabled={!!busy} className="btn-cinema py-2">
              {busy === 'analyze' ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
              AI 拆解长难句
            </button>
            <button onClick={runPractice} disabled={!!busy}
              className="flex items-center gap-2 px-4 py-2 border text-[10px] tracking-[0.15em]"
              style={{ borderColor: 'var(--hairline-strong)', color: 'var(--silver)' }}>
              {busy === 'practice' ? <Loader2 size={13} className="animate-spin" /> : <ListChecks size={13} />}
              生成习题
            </button>
          </div>

          {/* 标签页 */}
          <div className="flex gap-6 mt-8 border-b" style={{ borderColor: 'var(--hairline)' }}>
            <button onClick={() => setTab('analysis')} className="pb-3 text-[10px] tracking-[0.15em]"
              style={{ color: tab === 'analysis' ? 'var(--accent)' : 'var(--text-muted)' }}>语法拆解</button>
            <button onClick={() => setTab('practice')} className="pb-3 text-[10px] tracking-[0.15em]"
              style={{ color: tab === 'practice' ? 'var(--accent)' : 'var(--text-muted)' }}>习题练习 ({practices.length})</button>
          </div>

          {tab === 'analysis' && (
            <div className="mt-6">
              {analysis ? (
                <div className="space-y-8">
                  {analysis.summary && (
                    <div>
                      <div className="eyebrow mb-3 flex items-center gap-2"><AlignLeft size={12} /> 内容概括</div>
                      <p className="text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>{analysis.summary}</p>
                    </div>
                  )}
                  {analysis.grammar_points && analysis.grammar_points.length > 0 && (
                    <div>
                      <div className="eyebrow mb-3">GRAMMAR · 语法要点</div>
                      <div className="space-y-4">
                        {analysis.grammar_points.map((g, i) => (
                          <div key={i} className="border-l-2 pl-4" style={{ borderColor: 'var(--accent)' }}>
                            <div className="text-sm" style={{ color: 'var(--white)' }}>{g.point}</div>
                            {g.example && <div className="text-xs italic mt-1" style={{ color: 'var(--silver)' }}>“{g.example}”</div>}
                            <div className="text-xs mt-1" style={{ color: 'var(--text-secondary)' }}>{g.explanation}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  {analysis.long_sentences && analysis.long_sentences.length > 0 && (
                    <div>
                      <div className="eyebrow mb-3">LONG SENTENCES · 长难句拆解</div>
                      <div className="space-y-5">
                        {analysis.long_sentences.map((s, i) => (
                          <div key={i} className="glass-panel p-5">
                            <div className="text-sm leading-relaxed" style={{ color: 'var(--white)' }}>{s.sentence}</div>
                            <div className="text-xs mt-3" style={{ color: 'var(--accent)' }}>结构：{s.structure}</div>
                            <div className="text-xs mt-2" style={{ color: 'var(--text-secondary)' }}>译文：{s.translation}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  {analysis.expressions && analysis.expressions.length > 0 && (
                    <div>
                      <div className="eyebrow mb-3 flex items-center gap-2"><Languages size={12} /> EXPRESSIONS · 口语表达</div>
                      <div className="space-y-3">
                        {analysis.expressions.map((e, i) => (
                          <div key={i} className="flex flex-wrap items-baseline gap-3 text-sm">
                            <span style={{ color: 'var(--accent)' }}>{e.expression}</span>
                            <span style={{ color: 'var(--text-secondary)' }}>{e.meaning}</span>
                            {e.example && <span className="text-xs italic w-full" style={{ color: 'var(--text-muted)' }}>“{e.example}”</span>}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="py-12 text-center">
                  <Sparkles size={22} strokeWidth={1} className="mx-auto mb-4" style={{ color: 'var(--text-muted)' }} />
                  <p className="text-xs" style={{ color: 'var(--text-muted)' }}>点击上方「AI 拆解长难句」生成语法分析（需配置 LLM）</p>
                </div>
              )}
            </div>
          )}

          {tab === 'practice' && (
            <div className="mt-6 space-y-6">
              {practices.length === 0 ? (
                <div className="py-12 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                  还没有习题。点击「生成习题」基于本节原文出题。
                </div>
              ) : practices.map((p) => (
                <div key={p.id} className="glass-panel p-5">
                  <div className="eyebrow mb-3">{p.type === 'choice' ? '选择题' : '填空题'}</div>
                  <p className="text-sm mb-4" style={{ color: 'var(--white)' }}>{p.question}</p>
                  {p.type === 'choice' && p.options?.length > 0 ? (
                    <div className="space-y-2">
                      {p.options.map((opt, i) => (
                        <button key={i} onClick={() => answer(p, opt.charAt(0))}
                          className="w-full text-left px-4 py-2 border text-sm transition-colors hover:border-accent"
                          style={{
                            borderColor: p.user_answer && opt.charAt(0) === p.answer ? 'var(--accent)' : 'var(--hairline)',
                            color: 'var(--text-secondary)',
                          }}>
                          {opt}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="flex gap-2">
                      <input id={`blank-${p.id}`} placeholder="输入答案" className="flex-1 px-4 py-2 text-sm" style={{ color: 'var(--text-primary)' }} />
                      <button onClick={() => {
                        const el = document.getElementById(`blank-${p.id}`) as HTMLInputElement
                        if (el?.value.trim()) answer(p, el.value.trim())
                      }} className="btn-cinema py-2">提交</button>
                    </div>
                  )}
                  {p.is_correct !== null && (
                    <div className="mt-4 text-xs" style={{ color: p.is_correct ? 'var(--accent)' : 'var(--text-muted)' }}>
                      {p.is_correct ? '✓ 回答正确' : `✗ 正确答案：${p.answer}`}
                      {p.explanation && <div className="mt-1" style={{ color: 'var(--text-secondary)' }}>{p.explanation}</div>}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
