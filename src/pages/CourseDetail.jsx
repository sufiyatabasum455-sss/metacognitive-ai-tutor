import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import StudyMaterial from '../components/StudyMaterial'
import AlgorithmPath from '../components/AlgorithmPath'
import { ClassPill, ProgressBar, SectionTitle } from '../components/UI'
import Icon from '../lib/Icon'
import { api } from '../lib/api'
import { useAuth } from '../lib/useLocalState'

export default function CourseDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user } = useAuth()
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [open, setOpen] = useState(null)

  useEffect(() => {
    let alive = true
    /* Every course change clears the old course first, so a slow answer can never paint another course. */
    setData(null)
    setError('')
    setOpen(null)
    api(`/courses/${id}`)
      .then((res) => {
        if (!alive) return
        setData(res)
        setOpen(res.lessons[0]?.id || null)
      })
      .catch((err) => alive && setError(err.message))
    return () => {
      alive = false
    }
  }, [id])

  const toggleBookmark = async () => {
    try {
      const res = await api(`/bookmarks/${id}`, { method: 'POST' })
      setData((d) => ({ ...d, bookmarked: res.bookmarked }))
    } catch (err) {
      setError(err.message)
    }
  }

  if (error) {
    return (
      <div className="page">
        <div className="callout danger">{error}</div>
        <button className="btn btn-outline" style={{ marginTop: 12 }} onClick={() => navigate('/catalog')}>Back to catalog</button>
      </div>
    )
  }

  if (!data) {
    return (
      <div className="page center" style={{ minHeight: '50vh' }}>
        <span className="spinner" aria-label="Loading course" />
      </div>
    )
  }

  const course = data.course
  const lessons = data.lessons
  const study = data.study || []
  const badges = data.badges || []
  const next = lessons.find((l) => !l.done) || lessons[0]
  const totalQuestions = lessons.reduce((s, l) => s + l.questions, 0)

  return (
    <div className="page">
      <button className="btn btn-ghost btn-sm" onClick={() => navigate(-1)} style={{ marginBottom: 16, paddingLeft: 0 }}>
        <Icon name="ArrowLeft" size={14} /> Back
      </button>

      <div className="glass" style={{ padding: 28, borderRadius: 'var(--radius-lg)', position: 'relative', overflow: 'hidden', marginBottom: 20 }}>
        <div style={{ position: 'absolute', inset: 0, background: `radial-gradient(600px 320px at 88% -20%, ${course.accent}22, transparent 65%)` }} />
        <div style={{ position: 'relative', display: 'flex', gap: 22, flexWrap: 'wrap', alignItems: 'flex-start' }}>
          <div style={{ width: 86, height: 86, borderRadius: 24, display: 'grid', placeItems: 'center', background: `${course.accent}18`, border: `1px solid ${course.accent}55`, color: course.accent, boxShadow: `0 0 40px -14px ${course.accent}`, flex: 'none' }}>
            <Icon name={course.icon} size={40} />
          </div>
          <div className="grow" style={{ minWidth: 260 }}>
            <div className="row gap-8 wrap" style={{ marginBottom: 10 }}>
              <span className="tag" style={{ color: course.accent }}>{course.category}</span>
              <span className="tag" style={{ color: 'var(--text-2)', borderColor: 'var(--line-strong)', background: 'transparent' }}>{course.level}</span>
              <ClassPill classKey={user?.classKey || 'discovery'} size={10} />
            </div>
            <h1 style={{ fontSize: 'clamp(26px,3vw,38px)', marginBottom: 8 }}>{course.title}</h1>
            <p style={{ color: 'var(--text-2)', maxWidth: 620 }}>{course.desc}</p>
            <div className="row wrap gap-16" style={{ marginTop: 16, fontSize: 12.5, color: 'var(--text-3)' }}>
              <span className="row" style={{ gap: 5 }}><Icon name="Layers" size={13} /> {lessons.length} lessons</span>
              <span className="row" style={{ gap: 5 }}><Icon name="BookOpen" size={13} /> {totalQuestions} questions</span>
              <span className="row" style={{ gap: 5 }}><Icon name="Star" size={13} /> {course.rating} rating</span>
              <span className="row" style={{ gap: 5 }}><Icon name="Route" size={13} /> {course.track} track</span>
            </div>
          </div>
          <div className="col gap-8" style={{ minWidth: 200 }}>
            <button className="btn btn-primary" onClick={() => navigate(`/learn/${course.id}${next ? `?lesson=${next.id}` : ''}`)}>
              <Icon name="Play" size={15} /> {course.progress > 0 ? 'Continue course' : 'Start course'}
            </button>
            <button className="btn btn-outline" onClick={() => navigate('/assessments')}>
              <Icon name="Target" size={15} /> Take detection quiz
            </button>
            <button className="btn btn-ghost btn-sm" onClick={toggleBookmark}>
              <Icon name="Bookmark" size={14} /> {data.bookmarked ? 'In my list' : 'Save to my list'}
            </button>
          </div>
        </div>

        <div style={{ position: 'relative', marginTop: 24 }}>
          <div className="row-between tiny" style={{ marginBottom: 6 }}>
            <span className="dim">Your progress in {course.title}</span>
            <span style={{ color: course.accent }}>{course.progress}%</span>
          </div>
          <ProgressBar value={course.progress} />
        </div>
      </div>

      <div className="grid" style={{ gridTemplateColumns: '1.7fr 1fr', gap: 18 }}>
        <div className="col gap-16">
          <div className="glass card">
            <SectionTitle
              title="Lessons"
              action={<span className="tiny dim">{lessons.filter((l) => l.done).length} of {lessons.length} done</span>}
              style={{ marginBottom: 12 }}
            />
            <div className="col gap-8">
              {lessons.map((l, i) => {
                const isOpen = open === l.id
                return (
                  <div key={l.id} style={{ borderRadius: 14, border: '1px solid var(--line)', background: isOpen ? 'var(--surface)' : 'transparent', overflow: 'hidden' }}>
                    <button
                      className="row-between"
                      onClick={() => setOpen(isOpen ? null : l.id)}
                      style={{ width: '100%', padding: '13px 15px', background: 'none', border: 'none', cursor: 'pointer', textAlign: 'left' }}
                      aria-expanded={isOpen}
                    >
                      <div className="row gap-12">
                        <span style={{ width: 30, height: 30, borderRadius: 9, display: 'grid', placeItems: 'center', background: l.done ? 'rgba(52,255,176,.14)' : 'var(--surface-2)', color: l.done ? 'var(--mastery)' : 'var(--text-3)', fontSize: 12, fontFamily: 'var(--font-display)', fontWeight: 600 }}>
                          {l.done ? <Icon name="Check" size={13} /> : String(i + 1).padStart(2, '0')}
                        </span>
                        <div>
                          <div style={{ fontSize: 13.5, fontWeight: 500 }}>{l.title}</div>
                          <div className="tiny dim">{l.questions} questions · {l.minutes} min · mastery {l.mastery}%</div>
                        </div>
                      </div>
                      <Icon name={isOpen ? 'ChevronUp' : 'ChevronDown'} size={16} style={{ color: 'var(--text-3)' }} />
                    </button>
                    {isOpen && (
                      <div style={{ padding: '0 15px 14px 57px' }} className="col gap-6">
                        <div className="tiny dim">Question bank: {l.questions} items, each with a confidence rating.</div>
                        <div className="row gap-8 wrap">
                          <button className="btn btn-sm btn-outline" onClick={() => navigate(`/learn/${course.id}?lesson=${l.id}`)}>
                            Open lesson <Icon name="ArrowRight" size={13} />
                          </button>
                          {l.done && <span className="tag" style={{ color: 'var(--mastery)' }}>best {l.bestScore}%</span>}
                        </div>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>

          <StudyMaterial study={study} accent={course.accent} onOpen={(lessonId) => navigate(`/learn/${course.id}?lesson=${lessonId}`)} />
        </div>

        <div className="col gap-16">
          <div className="glass card">
            <SectionTitle title="Next up" style={{ marginBottom: 12 }} />
            <div className="row gap-10" style={{ marginBottom: 12 }}>
              <span style={{ width: 36, height: 36, borderRadius: 11, display: 'grid', placeItems: 'center', background: `${course.accent}18`, color: course.accent }}>
                <Icon name="PlayCircle" size={17} />
              </span>
              <div>
                <div className="strong" style={{ fontSize: 13 }}>{next?.title}</div>
                <div className="tiny dim">{next?.questions} questions · {next?.minutes} min</div>
              </div>
            </div>
            <button className="btn btn-sm btn-primary btn-block" onClick={() => navigate(`/learn/${course.id}${next ? `?lesson=${next.id}` : ''}`)}>
              {next?.done ? 'Review lesson' : 'Start lesson'}
            </button>
          </div>

          <AlgorithmPath plan={data.plan} path={data.path} accent={course.accent} />

          <div className="glass card">
            <SectionTitle title="Your badges in this course" style={{ marginBottom: 12 }} />
            <div className="col gap-10">
              {badges.map((b) => (
                <div key={b.id} className="row gap-10" style={{ alignItems: 'flex-start' }}>
                  <span style={{ width: 34, height: 34, borderRadius: 10, display: 'grid', placeItems: 'center', background: `${b.color}16`, color: b.color, border: '1px solid var(--line)', flex: 'none', opacity: b.earned ? 1 : 0.45 }}>
                    <Icon name={b.earned ? b.icon : 'Lock'} size={15} />
                  </span>
                  <div className="grow" style={{ minWidth: 0 }}>
                    <div className="row-between">
                      <span style={{ fontSize: 12.5, fontWeight: 500 }}>{b.name}</span>
                      <span className="tiny" style={{ color: b.earned ? b.color : 'var(--text-3)' }}>{b.earned ? `+${b.xp} XP` : `${b.progress}%`}</span>
                    </div>
                    <div className="tiny dim">{b.desc}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
