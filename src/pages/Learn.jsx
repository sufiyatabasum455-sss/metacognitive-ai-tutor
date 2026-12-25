import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import Icon from '../lib/Icon'
import { ClassPill, ProgressBar, Ring } from '../components/UI'
import { classes } from '../data/mock'
import { api } from '../lib/api'
import { useAuth } from '../lib/useLocalState'
import { celebrateResponse } from '../lib/celebrate'

const confidenceLabels = ['Guess', 'Unsure', 'Maybe', 'Fairly sure', 'Certain']

/* The question style of each class algorithm. */
const styleLabel = { challenge: 'challenge', evidence: 'evidence', misconception: 'spot the trap', scaffold: 'guided' }

/* The feedback opening line of each class strategy. */
const feedbackLead = {
  mastery: { ok: 'Rule applied.', no: 'Rule missed.' },
  impostor: { ok: 'Proof collected.', no: 'Useful data — not proof yet.' },
  blindspot: { ok: 'Trap avoided.', no: 'Trap found.' },
  discovery: { ok: 'Good step.', no: 'Not yet. Let us learn it together.' },
}

const approaches = [
  { key: 'mastery', label: 'ASCEND', icon: 'TrendingUp' },
  { key: 'impostor', label: 'ANCHOR', icon: 'Anchor' },
  { key: 'blindspot', label: 'PRISM', icon: 'Triangle' },
  { key: 'discovery', label: 'LANTERN', icon: 'Lamp' },
]

const approachContent = {
  mastery: {
    title: 'Compress and extend',
    tip: 'Read the power sheet, then prove it once. A correct answer with high confidence moves you on.',
  },
  impostor: {
    title: 'Evidence of competence',
    tip: 'Answer before you look at the hint. Your confidence rating is the evidence this lesson uses.',
  },
  blindspot: {
    title: 'Confront and rebuild',
    tip: 'A fast, sure answer can still be wrong. Read the explanation even when you are correct.',
  },
  discovery: {
    title: 'Illuminate the basics',
    tip: 'Take your time. Choose "Guess" or "Unsure" when that is true — the tutor adapts to it.',
  },
}

export default function Learn() {
  const { id } = useParams()
  const [search] = useSearchParams()
  const wantedLesson = search.get('lesson')
  const navigate = useNavigate()
  const { user } = useAuth()

  const [data, setData] = useState(null)
  const [lesson, setLesson] = useState(null)
  const [lessonId, setLessonId] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [qIndex, setQIndex] = useState(0)
  const [choice, setChoice] = useState(null)
  const [confidence, setConfidence] = useState(0)
  const [checked, setChecked] = useState(null)
  const [items, setItems] = useState([])
  const [summary, setSummary] = useState(null)
  const [busy, setBusy] = useState(false)

  const [notes, setNotes] = useState('')
  const [noteState, setNoteState] = useState('')
  const [bookmarked, setBookmarked] = useState(false)
  const [searchQ, setSearchQ] = useState('')
  const [searchResults, setSearchResults] = useState([])
  const [searching, setSearching] = useState(false)
  const [searchError, setSearchError] = useState('')
  const [explainExtract, setExplainExtract] = useState('')
  const [explainLoading, setExplainLoading] = useState(false)
  const [view, setView] = useState(user?.classKey || 'impostor')
  const manualView = useRef(false)

  /* Follow the account class until the learner picks a mode by hand. */
  useEffect(() => {
    if (!manualView.current && user?.classKey) setView(user.classKey)
  }, [user?.classKey])

  const chooseView = (key) => {
    manualView.current = true
    setView(key)
  }

  const qStart = useRef(Date.now())
  const lessonStart = useRef(Date.now())
  const explainCache = useRef(new Map())
  const courseReq = useRef(0)
  const lessonReq = useRef(0)
  const courseTitleRef = useRef('')
  const resultsRef = useRef(null)

  useEffect(() => { setSearchResults([]); setSearchQ(''); setSearchError('') }, [lessonId])

  const runWebSearch = async () => {
    const q = searchQ.trim()
    setSearchError('')
    if (!q) {
      setSearchError('Type a word or a question first.')
      return
    }
    setSearching(true)
    setSearchResults([])
    try {
      const res = await api('/search', { method: 'POST', body: { q, context: courseTitleRef.current } })
      const list = res.results || []
      setSearchResults(list)
      if (!list.length) setSearchError('No results found. Try different words.')
      else setTimeout(() => resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 100)
    } catch (err) {
      setSearchError(err.message || 'Search failed. Try again.')
    } finally {
      setSearching(false)
    }
  }

  const loadLesson = useCallback(
    async (lid, mode = view) => {
      const req = ++lessonReq.current
      setLessonId(lid)
      setQIndex(0)
      setChoice(null)
      setConfidence(0)
      setChecked(null)
      setItems([])
      setSummary(null)
      setLesson(null)
      setNotes('')
      setNoteState('')
      setExplainExtract('')
      qStart.current = Date.now()
      lessonStart.current = Date.now()
      try {
        const res = await api(`/courses/${id}/lessons/${lid}?mode=${mode}`)
        if (req !== lessonReq.current) return
        setLesson(res.lesson)
        setNotes(res.note || '')
        setSearchQ(res.lesson?.title || '')
        /* Ask the web for a plain-language explanation of this topic. */
        if (res.lesson?.title) {
          const cacheKey = `${res.lesson.title}|${courseTitleRef.current}`
          const cached = explainCache.current.get(cacheKey)
          if (cached) {
            setExplainExtract(cached)
            setExplainLoading(false)
          } else {
            setExplainLoading(true)
            api('/search', { method: 'POST', body: { q: res.lesson.title, context: courseTitleRef.current } })
              .then((r) => {
                if (req !== lessonReq.current) return
                const first = (r.results || []).find((x) => x.extract) || (r.results || [])[0]
                const text = first?.extract || first?.snippet || ''
                if (text) explainCache.current.set(cacheKey, text)
                setExplainExtract(text)
              })
              .catch(() => {})
              .finally(() => { if (req === lessonReq.current) setExplainLoading(false) })
          }
        }
      } catch (err) {
        if (req === lessonReq.current) setError(err.message)
      }
    },
    [id, view]
  )

  useEffect(() => {
    const req = ++courseReq.current
    const wanted = wantedLesson
    setLoading(true)
    setError('')
    setData(null)
    setLesson(null)
    setItems([])
    setSummary(null)
    api(`/courses/${id}?mode=${view}`)
      .then((res) => {
        if (req !== courseReq.current) return
        setData(res)
        courseTitleRef.current = res.course?.title || ''
        setBookmarked(!!res.bookmarked)
        const next = (wanted && res.lessons.find((l) => l.id === wanted)) || res.lessons.find((l) => !l.done) || res.lessons[0]
        if (next) loadLesson(next.id, view)
      })
      .catch((err) => req === courseReq.current && setError(err.message))
      .finally(() => req === courseReq.current && setLoading(false))
  }, [id, wantedLesson])

  /* Re-load the course and the current lesson when the learner switches study mode. */
  useEffect(() => {
    if (!data) return
    const req = ++courseReq.current
    api(`/courses/${id}?mode=${view}`)
      .then((res) => {
        if (req !== courseReq.current) return
        setData(res)
        setBookmarked(!!res.bookmarked)
      })
      .catch(() => {})
    if (lessonId) loadLesson(lessonId, view)
  }, [view])

  const questions = lesson?.questions || []
  const q = questions[qIndex]
  const c = classes[view] || classes.discovery
  const approach = approachContent[view] || approachContent.discovery
  const fb = feedbackLead[view] || feedbackLead.discovery

  const checkAnswer = async () => {
    if (choice === null || !confidence || !q) return
    setBusy(true)
    try {
      const seconds = Math.max(1, Math.round((Date.now() - qStart.current) / 1000))
      const res = await api(`/courses/${id}/lessons/${lessonId}/answer`, {
        method: 'POST',
        body: { questionId: q.id, choice, confidence, seconds, mode: view },
      })
      celebrateResponse(res, user?.level || 0)
      setChecked({ ...res, seconds })
      setItems((prev) => {
        const next = [...prev]
        next[qIndex] = { question: q, choice, reported: confidence, ...res, seconds }
        return next
      })
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const nextQuestion = () => {
    if (qIndex < lesson.questions.length - 1) {
      setQIndex((i) => i + 1)
      setChoice(null)
      setConfidence(0)
      setChecked(null)
      qStart.current = Date.now()
    }
  }

  const finishLesson = async () => {
    setBusy(true)
    try {
      const seconds = Math.round((Date.now() - lessonStart.current) / 1000)
      const res = await api(`/courses/${id}/lessons/${lessonId}/finish`, { method: 'POST', body: { seconds, mode: view } })
      celebrateResponse(res, user?.level || 0)
      const done = items.filter(Boolean)
      const avgConf = Math.round((done.reduce((s, x) => s + x.reported, 0) / Math.max(1, done.length)) * 20)
      setSummary({ ...res, avgConf, seconds })
      const refreshed = await api(`/courses/${id}`)
      setData(refreshed)
      setBookmarked(!!refreshed.bookmarked)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const saveNote = async () => {
    setNoteState('saving')
    try {
      await api('/notes', { method: 'PUT', body: { courseId: id, lessonId, body: notes } })
      setNoteState('saved')
    } catch (err) {
      setNoteState(err.message)
    }
  }

  const toggleBookmark = async () => {
    try {
      const res = await api(`/bookmarks/${id}`, { method: 'POST' })
      setBookmarked(res.bookmarked)
    } catch {
      /* keep the current state */
    }
  }

  const goNextLesson = () => {
    const list = data?.lessons || []
    const i = list.findIndex((l) => l.id === lessonId)
    const next = list[i + 1]
    if (next) loadLesson(next.id)
    else navigate('/assessments')
  }

  if (loading) {
    return (
      <div className="page center" style={{ minHeight: '60vh' }}>
        <span className="spinner" aria-label="Loading lesson" />
      </div>
    )
  }

  if (error && !lesson) {
    return (
      <div className="page">
        <div className="callout danger">{error}</div>
        <button className="btn btn-outline" style={{ marginTop: 12 }} onClick={() => navigate('/courses')}>
          Back to my courses
        </button>
      </div>
    )
  }

  const course = data?.course
  const lessons = data?.lessons || []
  const answered = items.filter(Boolean).length
  const totalQ = questions.length
  const allAnswered = answered === totalQ && totalQ > 0

  return (
    <div className="learn-shell">
      <aside className="learn-nav">
        <div className="row gap-10" style={{ marginBottom: 18 }}>
          <div style={{ width: 38, height: 38, borderRadius: 11, display: 'grid', placeItems: 'center', background: `${course?.accent}18`, color: course?.accent, border: `1px solid ${course?.accent}44`, flex: 'none' }}>
            <Icon name={course?.icon || 'Code2'} size={18} />
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 13.5, fontWeight: 600 }}>{course?.title}</div>
            <div className="tiny dim">{lessons.length} lessons · {course?.track} track</div>
          </div>
        </div>

        <ProgressBar value={course?.progress || 0} className="thin" />
        <div className="row-between tiny dim" style={{ margin: '7px 0 18px' }}>
          <span>{course?.progress || 0}% complete</span>
          <span>{lessons.filter((l) => l.done).length}/{lessons.length} done</span>
        </div>

        <div className="eyebrow" style={{ padding: '0 8px 8px' }}>Lessons</div>
        <div className="col gap-3" style={{ gap: 3 }}>
          {lessons.map((l) => (
            <div
              key={l.id}
              className={`lesson-item ${l.id === lessonId ? 'active' : ''}`}
              onClick={() => loadLesson(l.id)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => e.key === 'Enter' && loadLesson(l.id)}
            >
              <span className={`state ${l.done ? 'done' : l.id === lessonId ? 'now' : ''}`}>{l.done ? '✓' : ''}</span>
              <span style={{ flex: 1 }}>{l.title}</span>
              <span className="tiny dim">{l.minutes}m</span>
            </div>
          ))}
        </div>

        <div className="divider" />
        <div className="eyebrow" style={{ padding: '0 8px 8px' }}>Lesson mastery</div>
        <div className="row gap-10" style={{ padding: '0 8px' }}>
          <Ring value={lesson?.mastery ?? 0} size={54} stroke={5} color={c.color} label={`${lesson?.mastery ?? 0}%`} />
          <div className="tiny dim">BKT estimate from your answers in this lesson.</div>
        </div>

        <button className="btn btn-sm btn-outline btn-block" style={{ marginTop: 18 }} onClick={() => navigate(`/catalog/${id}`)}>
          <Icon name="ListTree" size={14} /> Course overview
        </button>
      </aside>

      <main className="learn-main">
        <div className="row-between wrap gap-12" style={{ marginBottom: 18 }}>
          <div className="row gap-10 wrap">
            <span className="learn-approach" style={{ '--zone': c.color }}>
              <Icon name="Route" size={11} /> {c.approach}
            </span>
            <span className="tiny dim">{c.approachTag}</span>
          </div>
          <div className="row gap-6 wrap">
            {approaches.map((a) => (
              <button key={a.key} className={`chip ${view === a.key ? 'active' : ''}`} onClick={() => chooseView(a.key)} title={`Switch to ${a.label}`}>
                <Icon name={a.icon} size={12} /> {a.label}
              </button>
            ))}
          </div>
        </div>

        <motion.div key={lessonId} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }}>
          <div className="row-between wrap gap-12" style={{ marginBottom: 14 }}>
            <div>
              <div className="eyebrow">Lesson {lessons.findIndex((l) => l.id === lessonId) + 1} of {lessons.length}</div>
              <h1 style={{ fontSize: 26, marginTop: 6 }}>{lesson?.title}</h1>
            </div>
            <div className="row gap-8">
              <button
                className="icon-btn"
                onClick={toggleBookmark}
                title={bookmarked ? 'Remove bookmark' : 'Bookmark course'}
                aria-label="Bookmark course"
                aria-pressed={bookmarked}
                style={bookmarked ? { color: 'var(--cyan)', borderColor: 'rgba(79,70,229,.45)' } : undefined}
              >
                <Icon name="Bookmark" size={16} />
              </button>
              <button className="icon-btn" title="Open my notes" aria-label="Notes" onClick={() => document.getElementById('lesson-notes')?.focus()}>
                <Icon name="StickyNote" size={16} />
              </button>
              <button className="icon-btn" title="Report a problem" aria-label="Report" onClick={() => navigate('/settings')}>
                <Icon name="Flag" size={16} />
              </button>
            </div>
          </div>

          <div className="callout" style={{ borderColor: `${c.color}55`, marginBottom: 14 }}>
            <strong style={{ color: c.color }}>{c.approach} · {approach.title}.</strong> {approach.tip}
          </div>

          {lesson?.guide?.steps?.length ? (
            <div className="glass content-card" style={{ marginBottom: 14, borderColor: `${c.color}44` }}>
              <div className="row-between" style={{ marginBottom: 10 }}>
                <h3 style={{ fontSize: 15 }}>{lesson.guide.label} · how to study this</h3>
                <span className="tag" style={{ color: c.color }}>{lesson.guide.focus}</span>
              </div>
              {lesson.guide.strategy?.name && (
                <div className="col gap-4 tiny" style={{ marginBottom: 12, padding: '9px 11px', borderRadius: 10, background: 'var(--surface)', border: '1px solid var(--line)', lineHeight: 1.55 }}>
                  <div><strong style={{ color: c.color }}>{lesson.guide.strategy.name} strategy:</strong> {lesson.guide.strategy.explanation}</div>
                  <div className="dim">Questions: {lesson.guide.strategy.questions}</div>
                  <div className="dim">Feedback: {lesson.guide.strategy.feedback}</div>
                </div>
              )}
              <div className="col gap-8">
                {lesson.guide.steps.map((step, i) => (
                  <div key={step} className="row" style={{ alignItems: 'flex-start', gap: 10 }}>
                    <span style={{ width: 22, height: 22, borderRadius: 7, display: 'grid', placeItems: 'center', background: `${c.color}18`, color: c.color, flex: 'none', fontSize: 11, fontWeight: 600 }}>{i + 1}</span>
                    <span className="small" style={{ color: 'var(--text-2)' }}>{step}</span>
                  </div>
                ))}
              </div>
              {lesson.guide.watchOut && (
                <p className="tiny" style={{ color: 'var(--discovery)', marginTop: 10 }}>{lesson.guide.watchOut}</p>
              )}
              {lesson.guide.questions?.length ? (
                <div style={{ marginTop: 14 }}>
                  <div className="eyebrow" style={{ marginBottom: 8 }}>Questions you will answer</div>
                  <div className="col gap-6">
                    {lesson.guide.questions.map((qq) => (
                      <div key={qq.n} className="row" style={{ alignItems: 'flex-start', gap: 8 }}>
                        <span className="tag" style={{ color: c.color, flex: 'none' }}>{qq.kind}</span>
                        <span className="small" style={{ color: 'var(--text-2)' }}>{qq.text}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}

          <div className="glass content-card" style={{ marginBottom: 14 }}>
            <h3 style={{ fontSize: 16, marginBottom: 8 }}>Concept</h3>
            <p className="small" style={{ color: 'var(--text-2)', lineHeight: 1.7, marginBottom: 12 }}>{lesson?.intro}</p>
            <div className="col gap-8">
              {lesson?.points?.map((p) => (
                <div key={p} className="row" style={{ alignItems: 'flex-start', gap: 10 }}>
                  <span style={{ width: 20, height: 20, borderRadius: 7, display: 'grid', placeItems: 'center', background: `${c.color}18`, color: c.color, flex: 'none', marginTop: 1 }}>
                    <Icon name="Check" size={11} />
                  </span>
                  <span className="small" style={{ color: 'var(--text-2)' }}>{p}</span>
                </div>
              ))}
            </div>
            {lesson?.code && <pre className="code" style={{ marginTop: 14, whiteSpace: 'pre-wrap' }}>{lesson.code}</pre>}
          </div>

          {/* ---- explain & videos ---- */}
          <div className="glass content-card" style={{ marginBottom: 14 }}>
            <div className="row-between" style={{ marginBottom: 12 }}>
              <h3 style={{ fontSize: 16 }}>Explain this topic</h3>
              <div className="row gap-6 wrap">
                {lesson?.title && (
                  <>
                    <a
                      className="btn btn-sm btn-outline"
                      href={`https://www.youtube.com/results?search_query=${lesson?.youtubeQuery || encodeURIComponent(`${lesson?.title || ''} tutorial`)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <Icon name="Youtube" size={13} /> Videos
                    </a>
                    <a
                      className="btn btn-sm btn-outline"
                      href={`https://www.youtube.com/results?search_query=${encodeURIComponent(`${lesson?.title || ''} explained simply`)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <Icon name="PlayCircle" size={13} /> Simple take
                    </a>
                  </>
                )}
              </div>
            </div>
            {explainLoading && <p className="tiny dim" style={{ marginBottom: 10 }}>MT is reading the web…</p>}
            {explainExtract && (
              <div className="callout" style={{ borderColor: `${c.color}55`, marginBottom: 12 }}>
                <strong style={{ color: c.color }}>MT says (from the web): </strong>
                <span className="small" style={{ color: 'var(--text-2)', lineHeight: 1.6 }}>{explainExtract}</span>
              </div>
            )}
            {lesson?.glossary?.length ? (
              <div className="col gap-8" style={{ marginBottom: 12 }}>
                {lesson.glossary.map((g) => (
                  <div key={g.term} className="row" style={{ alignItems: 'flex-start', gap: 10 }}>
                    <span className="tag" style={{ color: c.color, flex: 'none' }}>{g.term}</span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <span className="small" style={{ color: 'var(--text-2)', lineHeight: 1.5 }}>{g.sentence}</span>
                      {g.use && <div className="tiny dim" style={{ marginTop: 3 }}>{g.use}</div>}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="tiny dim" style={{ marginBottom: 12 }}>No key terms were found in this lesson.</p>
            )}

            <div className="row gap-8" style={{ marginBottom: 10 }}>
              <input
                className="input"
                style={{ flex: 1 }}
                placeholder="Ask the web about this topic…"
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && runWebSearch()}
              />
              <button type="button" className="btn btn-sm btn-primary" onClick={runWebSearch} disabled={searching}>
                <Icon name="Search" size={13} /> {searching ? 'Searching the web…' : 'Search web'}
              </button>
            </div>
            {searchError && <div className="callout warn tiny" style={{ marginBottom: 10 }}>{searchError}</div>}
            <div className="col gap-8" ref={resultsRef}>
              {searchResults.length > 0 && (
                <div className="tiny dim">Web results for “{searchQ.trim()}”. Open a result for the full article.</div>
              )}
              {searchResults.map((r, i) => (
                <a key={i} href={r.url} target="_blank" rel="noopener noreferrer" className="search-hit">
                  <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--cyan)' }}>{r.title}</div>
                  <div className="tiny dim" style={{ wordBreak: 'break-all' }}>{r.url}</div>
                  {r.extract && <div className="small" style={{ color: 'var(--text)', marginTop: 4, lineHeight: 1.6 }}>{r.extract}</div>}
                  {r.snippet && !r.extract && <div className="small" style={{ color: 'var(--text-2)', marginTop: 4, lineHeight: 1.5 }}>{r.snippet}</div>}
                </a>
              ))}
            </div>
          </div>

          {/* ---- question flow ---- */}
          <div className="glass content-card" style={{ marginBottom: 14 }}>
            <div className="row-between" style={{ marginBottom: 14 }}>
              <div className="row gap-8">
                <h3 style={{ fontSize: 16 }}>Knowledge check</h3>
                <span className="tag" style={{ color: c.color }}>{answered}/{totalQ} answered</span>
              </div>
              <span className="tiny dim">Confidence tagged on every question</span>
            </div>

            {!lesson ? (
              <div className="center" style={{ padding: 30 }}>
                <span className="spinner" aria-label="Loading lesson" />
              </div>
            ) : totalQ === 0 ? (
              <div className="callout" style={{ borderColor: `${c.color}55` }}>
                <strong style={{ color: c.color }}>Notes only.</strong> This lesson has study text but no questions. Read it,
                then move to the next lesson.
              </div>
            ) : !summary ? (
              <>
                <div className="q-progress" style={{ marginBottom: 16 }} aria-label="Question progress">
                  {questions.map((item, i) => {
                    const result = items[i]
                    const state = result ? (result.correct ? 'pass' : 'fail') : ''
                    return (
                      <span
                        key={item.id}
                        className={`q-dot ${state} ${!result && i === qIndex ? 'now' : ''}`}
                        title={result ? `Question ${i + 1}: ${result.correct ? 'correct' : 'wrong'}` : `Question ${i + 1}`}
                      >
                        {result ? <Icon name={result.correct ? 'Check' : 'X'} size={12} /> : i + 1}
                      </span>
                    )
                  })}
                </div>

                <motion.div key={q?.id || 'empty'} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.25 }}>
                    <div className="row-between" style={{ marginBottom: 10 }}>
                      <span className="tiny dim">Question {qIndex + 1} of {totalQ}</span>
                      <span className="row gap-6">
                        {q?.style && <span className="tag" style={{ color: 'var(--cyan)' }}>{styleLabel[q.style] || q.style}</span>}
                        <span className="tag" style={{ color: q?.difficulty === 'hard' ? 'var(--blindspot)' : q?.difficulty === 'medium' ? 'var(--discovery)' : 'var(--mastery)' }}>
                          {q?.difficulty}
                        </span>
                      </span>
                    </div>

                    {q?.brief && (
                      <div className="tiny" style={{ marginBottom: 10, padding: '8px 11px', borderRadius: 10, border: `1px solid ${c.color}44`, background: `${c.color}0d`, color: 'var(--text-2)' }}>
                        {q.brief}
                      </div>
                    )}
                    <p style={{ fontSize: 15, fontWeight: 500, marginBottom: 14, lineHeight: 1.6 }}>{q?.text}</p>
                    {q?.hint && !checked && (
                      <details style={{ marginBottom: 12 }}>
                        <summary className="tiny" style={{ cursor: 'pointer', color: c.color }}>Show hint</summary>
                        <p className="small" style={{ color: 'var(--text-2)', marginTop: 6, lineHeight: 1.6 }}>{q.hint}</p>
                      </details>
                    )}

                    <div className="options" role="radiogroup" aria-label="Answer options">
                      {q?.options.map((opt, i) => {
                        const isPicked = choice === i
                        const reveal = checked
                        const isRight = reveal && checked.correctIndex === i
                        const isWrongPick = reveal && isPicked && !checked.correct
                        return (
                          <button
                            key={i}
                            className={`option ${isPicked ? 'sel' : ''}`}
                            onClick={() => !checked && setChoice(i)}
                            role="radio"
                            aria-checked={isPicked}
                            disabled={!!checked}
                            style={
                              isRight
                                ? { borderColor: 'rgba(22,163,74,.45)', background: 'rgba(22,163,74,.06)' }
                                : isWrongPick
                                  ? { borderColor: 'rgba(220,38,38,.4)', background: 'rgba(220,38,38,.05)' }
                                  : undefined
                            }
                          >
                            <span className="key">{String.fromCharCode(65 + i)}</span>
                            <span style={{ flex: 1, whiteSpace: 'pre-wrap', textAlign: 'left' }}>{opt}</span>
                            {isRight && <Icon name="Check" size={16} style={{ color: 'var(--mastery)' }} />}
                            {isWrongPick && <Icon name="X" size={16} style={{ color: 'var(--blindspot)' }} />}
                          </button>
                        )
                      })}
                    </div>

                    <div style={{ marginTop: 18, padding: 14, borderRadius: 13, background: 'var(--surface)', border: '1px solid var(--line)' }}>
                      <div className="row-between" style={{ marginBottom: 9 }}>
                        <span className="small" style={{ fontWeight: 500 }}>How sure are you?</span>
                        <span className="tiny dim">{confidence ? confidenceLabels[confidence - 1] : 'Pick 1 to 5'}</span>
                      </div>
                      <div className="row gap-6" role="radiogroup" aria-label="Confidence rating">
                        {[1, 2, 3, 4, 5].map((n) => (
                          <button
                            key={n}
                            className={`chip ${confidence === n ? 'active' : ''}`}
                            onClick={() => !checked && setConfidence(n)}
                            role="radio"
                            aria-checked={confidence === n}
                            aria-label={`${n} of 5, ${confidenceLabels[n - 1]}`}
                            disabled={!!checked}
                            style={{ width: 40, justifyContent: 'center' }}
                          >
                            {n}
                          </button>
                        ))}
                      </div>
                      <div className="tiny dim" style={{ marginTop: 7 }}>
                        Confidence is 75% of your zone result, so an honest rating matters more than a high one.
                      </div>
                    </div>

                    {checked && (
                      <div className={`callout ${checked.correct ? '' : 'warn'}`} style={{ marginTop: 14 }}>
                        <strong style={{ color: checked.correct ? 'var(--mastery)' : 'var(--blindspot)' }}>
                          {checked.correct ? fb.ok : fb.no}
                        </strong>{' '}
                        {checked.explanation}
                        <div className="row gap-8 wrap" style={{ marginTop: 8 }}>
                          <span className="tag" style={{ color: c.color }}>{checked.zone === 'blindspot' ? 'Blind Spot' : checked.zone}</span>
                          <span className="tag" style={{ color: 'var(--text-2)', borderColor: 'var(--line-strong)', background: 'transparent' }}>
                            mastery {checked.mastery}%
                          </span>
                          <span className="tag" style={{ color: 'var(--text-2)', borderColor: 'var(--line-strong)', background: 'transparent' }}>
                            +{checked.xp} XP
                          </span>
                        </div>
                      </div>
                    )}

                    <div className="row-between" style={{ marginTop: 18 }}>
                      <button
                        className="btn btn-ghost btn-sm"
                        onClick={() => {
                          setChoice(null)
                          setConfidence(0)
                          setChecked(null)
                          setItems((prev) => {
                            const next = [...prev]
                            next[qIndex] = undefined
                            return next
                          })
                        }}
                        disabled={!checked}
                      >
                        <Icon name="RotateCcw" size={13} /> Try again
                      </button>
                      <div className="row gap-8">
                        {!checked ? (
                          <button className="btn btn-primary" onClick={checkAnswer} disabled={choice === null || !confidence || busy}>
                            <Icon name="Check" size={15} /> {busy ? 'Checking…' : 'Check answer'}
                          </button>
                        ) : qIndex < totalQ - 1 ? (
                          <button className="btn btn-primary" onClick={nextQuestion}>
                            Next question <Icon name="ArrowRight" size={14} />
                          </button>
                        ) : (
                          <button className="btn btn-primary" onClick={finishLesson} disabled={busy}>
                            <Icon name="CheckCheck" size={15} /> {busy ? 'Saving…' : 'Finish lesson'}
                          </button>
                        )}
                      </div>
                    </div>
                </motion.div>
              </>
            ) : (
              <div>
                <div className="row gap-16 wrap" style={{ alignItems: 'center' }}>
                  <Ring value={summary.score} size={96} stroke={7} color={c.color} label={`${summary.score}%`} sub="score" />
                  <div className="grow" style={{ minWidth: 200 }}>
                    <h3 style={{ fontSize: 18 }}>Lesson complete</h3>
                    <p className="small" style={{ color: 'var(--text-2)', marginTop: 4 }}>
                      {summary.correct} of {summary.total} correct · mean confidence {summary.avgConf}% · course {summary.courseProgress}%
                    </p>
                    <div className="row gap-8 wrap" style={{ marginTop: 10 }}>
                      <span className="tag" style={{ color: c.color }}>{c.approach} path</span>
                      <span className="tag" style={{ color: 'var(--text-2)', borderColor: 'var(--line-strong)', background: 'transparent' }}>
                        {summary.seconds}s total
                      </span>
                    </div>
                  </div>
                </div>

                <div className="col gap-8" style={{ marginTop: 16 }}>
                  {items.filter(Boolean).map((it, i) => (
                    <div key={it.question.id} className="row-between" style={{ padding: '8px 10px', borderRadius: 10, background: 'var(--surface)', border: '1px solid var(--line)' }}>
                      <span className="row gap-8 small" style={{ minWidth: 0 }}>
                        <Icon name={it.correct ? 'CheckCircle2' : 'XCircle'} size={14} style={{ color: it.correct ? 'var(--mastery)' : 'var(--blindspot)', flex: 'none' }} />
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>Q{i + 1} · {it.question.text}</span>
                      </span>
                      <span className="tiny nowrap dim">confidence {it.reported}/5 · {it.seconds}s</span>
                    </div>
                  ))}
                </div>

                <div className="row-between" style={{ marginTop: 16, flexWrap: 'wrap', gap: 10 }}>
                  <button className="btn btn-outline" onClick={() => loadLesson(lessonId)}>
                    <Icon name="RotateCcw" size={14} /> Retry lesson
                  </button>
                  <button className="btn btn-primary" onClick={goNextLesson}>
                    Next lesson <Icon name="ArrowRight" size={14} />
                  </button>
                </div>
              </div>
            )}

            {error && <div className="callout danger" style={{ marginTop: 12 }}>{error}</div>}
          </div>

          {allAnswered && !summary && (
            <p className="tiny dim center">All questions answered. Finish the lesson to save your progress.</p>
          )}

          <div className="row-between" style={{ marginTop: 18, flexWrap: 'wrap', gap: 10 }}>
            <button
              className="btn btn-outline"
              onClick={() => {
                const list = lessons
                const i = list.findIndex((l) => l.id === lessonId)
                if (i > 0) loadLesson(list[i - 1].id)
              }}
              disabled={lessons.findIndex((l) => l.id === lessonId) <= 0}
            >
              <Icon name="ArrowLeft" size={14} /> Previous lesson
            </button>
            <div className="row gap-8">
              <button className="btn btn-ghost btn-sm" onClick={() => navigate('/assessments')}><Icon name="Target" size={14} /> Module quiz</button>
              <button className="btn btn-primary" onClick={goNextLesson}>
                Next lesson <Icon name="ArrowRight" size={14} />
              </button>
            </div>
          </div>
        </motion.div>
      </main>

      <aside className="learn-side">
        <div className="glass card" style={{ padding: 16, marginBottom: 14 }}>
          <div className="row gap-10" style={{ marginBottom: 10 }}>
            <span className="mt-orb" style={{ width: 36, height: 36 }} />
            <div>
              <div className="strong" style={{ fontSize: 12.5 }}>MT · your tutor</div>
              <div className="tiny" style={{ color: 'var(--mastery)' }}>Reading this lesson</div>
            </div>
          </div>
          <div className="msg mt" style={{ maxWidth: '100%', marginBottom: 10 }}>
            <div className="bubble" style={{ fontSize: 12 }}>
              {lesson?.mastery < 50
                ? 'Your mastery estimate is still low here. Answer slowly, and rate your confidence honestly.'
                : 'You are close to a solid mastery estimate. One more correct, confident answer helps.'}
            </div>
          </div>
          <div className="col gap-6">
            <button className="btn btn-sm btn-primary btn-block" onClick={() => navigate('/quiz/module')}>
              <Icon name="Sparkles" size={13} /> Quiz me on this
            </button>
            <button className="btn btn-sm btn-ghost btn-block" onClick={() => navigate('/upload')}>
              <Icon name="Volume2" size={13} /> Voice lesson
            </button>
          </div>
        </div>

        <div className="glass card" style={{ padding: 16, marginBottom: 14 }}>
          <div className="row-between" style={{ marginBottom: 10 }}>
            <span className="eyebrow">Session</span>
            <Ring value={summary?.avgConf ?? Math.round((confidence || 0) * 20)} size={44} stroke={4} color={c.color} label={`${summary?.avgConf ?? Math.round((confidence || 0) * 20)}%`} />
          </div>
          <div className="col gap-8">
            {[
              ['Questions', `${answered} of ${totalQ}`],
              ['Lesson mastery', `${lesson?.mastery ?? 0}%`],
              ['Mean confidence', `${summary?.avgConf ?? '—'}%`],
            ].map(([k, v]) => (
              <div key={k} className="row-between tiny">
                <span className="dim">{k}</span>
                <span>{v}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="glass card" style={{ padding: 16, marginBottom: 14 }}>
          <div className="row-between" style={{ marginBottom: 10 }}>
            <span className="eyebrow">Study material</span>
            <span className="tiny dim">{data?.study?.length || 0} lessons</span>
          </div>
          <div className="col gap-8">
            {(data?.study || []).slice(0, 4).map((s) => (
              <button
                key={s.id}
                onClick={() => loadLesson(s.id)}
                style={{ textAlign: 'left', padding: 10, borderRadius: 11, background: 'var(--surface)', border: `1px solid ${s.id === lessonId ? 'var(--line-strong)' : 'var(--line)'}`, cursor: 'pointer' }}
              >
                <div style={{ fontSize: 12, fontWeight: 500 }}>{s.title}</div>
                <div className="tiny dim" style={{ marginTop: 3 }}>{s.level} · {s.questionCount} questions</div>
              </button>
            ))}
          </div>
          <button className="btn btn-sm btn-ghost btn-block" style={{ marginTop: 10 }} onClick={() => navigate(`/catalog/${id}`)}>
            Open all study material
          </button>
        </div>

        <div className="glass card" style={{ padding: 16 }}>
          <div className="eyebrow" style={{ marginBottom: 10 }}>My notes</div>
          <textarea
            id="lesson-notes"
            className="textarea"
            style={{ minHeight: 90, fontSize: 12.5 }}
            placeholder="Write a note for this lesson…"
            value={notes}
            onChange={(e) => {
              setNotes(e.target.value)
              setNoteState('')
            }}
          />
          <div className="row-between" style={{ marginTop: 10 }}>
            <span className="tiny dim">{noteState === 'saved' ? 'Saved to your account' : noteState === 'saving' ? 'Saving…' : `${notes.length} chars`}</span>
            <button className="btn btn-sm btn-outline" onClick={saveNote} disabled={noteState === 'saving'}>
              Save
            </button>
          </div>
        </div>

        <div style={{ marginTop: 14 }}>
          <ClassPill classKey={view} />
        </div>
      </aside>
    </div>
  )
}
