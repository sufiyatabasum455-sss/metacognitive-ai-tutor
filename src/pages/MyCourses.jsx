import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import CourseCard from '../components/CourseCard'
import { Empty, ProgressBar, SectionTitle } from '../components/UI'
import Icon from '../lib/Icon'
import { api } from '../lib/api'

export default function MyCourses() {
  const [tab, setTab] = useState('selected')
  const [courses, setCourses] = useState([])
  const [uploads, setUploads] = useState([])
  const [error, setError] = useState('')
  const navigate = useNavigate()

  useEffect(() => {
    api('/courses')
      .then((res) => setCourses(res.courses))
      .catch((err) => setError(err.message))
    api('/uploads')
      .then((res) => setUploads(res.uploads))
      .catch(() => setUploads([]))
  }, [])

  const started = courses.filter((c) => c.progress > 0)

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <span className="eyebrow">Your library</span>
          <h1>My <span className="grad-text">courses</span></h1>
          <p>Courses come from the catalog and from your own uploaded material. Every course keeps your own progress.</p>
        </div>
        <div className="row gap-8">
          <button className="btn btn-sm btn-outline" onClick={() => navigate('/catalog')}><Icon name="Compass" size={14} /> Explore</button>
          <button className="btn btn-sm btn-primary" onClick={() => navigate('/upload')}><Icon name="Upload" size={14} /> Upload material</button>
        </div>
      </div>

      {error && <div className="callout danger" style={{ marginBottom: 16 }}>{error}</div>}

      <div className="tabs" style={{ marginBottom: 22 }}>
        <button className={tab === 'selected' ? 'active' : ''} onClick={() => setTab('selected')}>
          Catalog Courses · {courses.length}
        </button>
        <button className={tab === 'uploaded' ? 'active' : ''} onClick={() => setTab('uploaded')}>
          Uploaded Courses · {uploads.length}
        </button>
      </div>

      {tab === 'selected' ? (
        <>
          <div className="grid g-auto" style={{ marginBottom: 26 }}>
            {courses.slice(0, 8).map((c) => (
              <CourseCard key={c.id} course={c} />
            ))}
            <button className="glass card" style={{ display: 'grid', placeItems: 'center', minHeight: 240, height: '100%', borderStyle: 'dashed', cursor: 'pointer', color: 'var(--text-3)' }} onClick={() => navigate('/catalog')}>
              <div className="center">
                <div style={{ width: 50, height: 50, borderRadius: 15, margin: '0 auto 10px', display: 'grid', placeItems: 'center', border: '1px solid var(--line)', color: 'var(--cyan)' }}>
                  <Icon name="Plus" size={22} />
                </div>
                <div style={{ fontSize: 13 }}>Add from catalog</div>
                <div className="tiny dim">50+ adaptive courses</div>
              </div>
            </button>
          </div>

          <SectionTitle title="Continue where you stopped" />
          <div className="col gap-12">
            {started.length ? (
              started.map((c) => (
                <div key={c.id} className="glass card row gap-16" style={{ alignItems: 'center', flexWrap: 'wrap' }}>
                  <div style={{ width: 48, height: 48, borderRadius: 13, display: 'grid', placeItems: 'center', background: `${c.accent}18`, color: c.accent, border: `1px solid ${c.accent}44`, flex: 'none' }}>
                    <Icon name={c.icon} size={22} />
                  </div>
                  <div className="grow" style={{ minWidth: 200 }}>
                    <div className="row-between">
                      <div className="strong" style={{ fontSize: 13.5 }}>{c.title}</div>
                      <span className="tiny dim">{c.lessonCount} lessons · 100 questions</span>
                    </div>
                    <ProgressBar value={c.progress} className="thin" />
                  </div>
                  <button className="btn btn-sm btn-primary" onClick={() => navigate(`/learn/${c.id}`)}>
                    Resume <Icon name="ArrowRight" size={13} />
                  </button>
                </div>
              ))
            ) : (
              <Empty icon="Compass" title="No course started yet" text="Open a course and answer the first question. Your progress is saved to this account." />
            )}
          </div>
        </>
      ) : (
        <div className="grid g2">
          {uploads.map((u) => (
            <div key={u.id} className="glass card">
              <div className="row-between" style={{ marginBottom: 12 }}>
                <div className="row gap-10">
                  <span style={{ width: 38, height: 38, borderRadius: 11, display: 'grid', placeItems: 'center', background: 'var(--surface-2)', color: u.status === 'ready' ? 'var(--cyan)' : 'var(--discovery)' }}>
                    <Icon name={u.kind === 'pdf' ? 'FileText' : 'FileType'} size={18} />
                  </span>
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 500, maxWidth: 240, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{u.filename}</div>
                    <div className="tiny dim">{u.pages} pages · {new Date(u.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</div>
                  </div>
                </div>
                <span className="tag" style={{ color: u.course_id ? 'var(--mastery)' : 'var(--discovery)' }}>
                  {u.course_id ? 'Course ready' : 'Needs text'}
                </span>
              </div>

              <div className="row-between">
                <span className="tiny dim">{u.course_id ? 'This course is yours alone' : 'Paste the text and build again'}</span>
                <button
                  className="btn btn-sm btn-primary"
                  onClick={() => navigate(u.course_id ? `/catalog/${u.course_id}` : '/upload')}
                >
                  {u.course_id ? 'Open' : 'Add text'} <Icon name="ArrowRight" size={13} />
                </button>
              </div>
            </div>
          ))}

          {!uploads.length && (
            <div className="glass card" style={{ gridColumn: '1 / -1' }}>
              <Empty icon="FileUp" title="No uploaded courses yet" text="Upload a lecture PDF or your notes. MT builds modules, atoms and quizzes from it." />
            </div>
          )}

          <button className="glass card" style={{ display: 'grid', placeItems: 'center', minHeight: 210, borderStyle: 'dashed', cursor: 'pointer', color: 'var(--text-3)' }} onClick={() => navigate('/upload')}>
            <div className="center">
              <div style={{ width: 50, height: 50, borderRadius: 15, margin: '0 auto 10px', display: 'grid', placeItems: 'center', border: '1px solid var(--line)', color: 'var(--cyan)' }}>
                <Icon name="Upload" size={22} />
              </div>
              <div style={{ fontSize: 13 }}>Upload new material</div>
              <div className="tiny dim">PDF, DOCX, PPTX, TXT, MD, images</div>
            </div>
          </button>
        </div>
      )}
    </div>
  )
}
