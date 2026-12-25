import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ClassPill, SectionTitle } from '../components/UI'
import Icon from '../lib/Icon'
import { assessments } from '../data/mock'
import { api } from '../lib/api'
import { useAuth } from '../lib/useLocalState'
import { classes } from '../data/mock'

const tone = {
  detection: '#4f46e5',
  confirmation: '#3b82f6',
  reign: '#16a34a',
  'module-python-2': '#8b5cf6',
  promotion: '#22c55e',
}

export default function Assessments() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const [live, setLive] = useState(null)

  useEffect(() => {
    api('/me/overview').then(setLive).catch(() => setLive(null))
  }, [])

  const classKey = live?.user?.classKey || user?.classKey || 'discovery'
  const cls = classes[classKey] || classes.discovery
  const stats = live?.stats || { accuracy: 0, confidence: 0, calibration: 0, quizzes: 0 }
  const attempts = live?.attempts || []

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <span className="eyebrow">Metacognitive assessment</span>
          <h1>Assessments & <span className="grad-text">class checks</span></h1>
          <p>Every quiz is proctored, freshly generated, and graded on the server. Timing is measured, not shown until you submit.</p>
        </div>
        <ClassPill classKey={classKey} />
      </div>

      <div className="grid" style={{ gridTemplateColumns: '1.5fr 1fr', gap: 18, marginBottom: 24 }}>
        <div className="glass" style={{ padding: 28, borderRadius: 'var(--radius-lg)', position: 'relative', overflow: 'hidden' }}>
          <div style={{ position: 'absolute', inset: 0, background: 'radial-gradient(500px 260px at 90% 0%, rgba(79,70,229,.09), transparent 70%)' }} />
          <div className="row gap-8" style={{ marginBottom: 14, position: 'relative' }}>
            <span className="tag" style={{ color: 'var(--impostor)' }}>Next step</span>
            <span className="tiny dim">Recommended after 2 modules</span>
          </div>
          <h2 style={{ fontSize: 25, marginBottom: 8, position: 'relative' }}>Promotion Exam</h2>
          <p style={{ color: 'var(--text-2)', maxWidth: 480, position: 'relative' }}>
            A full detection + confirmation cycle. Your class can move up or down. Recent calibration gains suggest you
            may be ready for Mastery.
          </p>
          <div className="row gap-16" style={{ margin: '20px 0', position: 'relative', flexWrap: 'wrap' }}>
            {[
              { i: 'HelpCircle', t: '24 questions' },
              { i: 'Timer', t: '~22 minutes' },
              { i: 'ShieldCheck', t: 'Proctored' },
              { i: 'Sparkles', t: '+300 XP on promotion' },
            ].map((x) => (
              <span key={x.t} className="row tiny" style={{ gap: 6, color: 'var(--text-2)' }}>
                <Icon name={x.i} size={13} style={{ color: 'var(--cyan)' }} /> {x.t}
              </span>
            ))}
          </div>
          <div className="row gap-10" style={{ position: 'relative', flexWrap: 'wrap' }}>
            <button className="btn btn-primary" onClick={() => navigate('/quiz/confirmation')}>
              <Icon name="LockOpen" size={15} /> Unlock with a module
            </button>
            <button className="btn btn-outline" onClick={() => navigate('/quiz/detection')}>
              <Icon name="Play" size={15} /> Practise detection
            </button>
          </div>
          <div className="callout" style={{ marginTop: 20, position: 'relative' }}>
            Unlocks after 2 modules or 7 days. Currently 1 of 2 modules complete.
          </div>
        </div>

        <div className="glass card">
          <SectionTitle title="Your class" style={{ marginBottom: 14 }} />
          <div className="row gap-12" style={{ marginBottom: 16 }}>
            <div style={{ width: 46, height: 46, borderRadius: 14, display: 'grid', placeItems: 'center', background: `${cls.color}22`, color: cls.color, border: `1px solid ${cls.color}66` }}>
              <Icon name="Shield" size={22} />
            </div>
            <div>
              <div style={{ fontFamily: 'var(--font-display)', fontSize: 17, letterSpacing: '.12em', textTransform: 'uppercase', color: cls.color }}>{cls.name}</div>
              <div className="tiny dim">{stats.quizzes ? `${stats.quizzes} assessments taken` : 'No assessment yet'} · {cls.approach} path</div>
            </div>
          </div>
          <div className="col gap-12">
            {[
              ['Accuracy', stats.accuracy, 'var(--mastery)'],
              ['Confidence', stats.confidence, cls.color],
              ['Calibration gap', stats.calibration, 'var(--discovery)'],
            ].map(([l, v, col]) => (
              <div key={l}>
                <div className="row-between tiny" style={{ marginBottom: 5 }}>
                  <span className="dim">{l}</span>
                  <span style={{ color: col }}>{v}%</span>
                </div>
                <div className="bar thin"><i style={{ width: `${v}%`, background: col, boxShadow: `0 0 12px ${col}` }} /></div>
              </div>
            ))}
          </div>
          <button className="btn btn-sm btn-block btn-outline" style={{ marginTop: 18 }} onClick={() => navigate('/reveal')}>
            <Icon name="Eye" size={14} /> Replay class reveal
          </button>
        </div>
      </div>

      <SectionTitle title="Available assessments" action={<span className="tiny dim">Fresh questions each attempt</span>} />
      <div className="grid g2" style={{ marginBottom: 26 }}>
        {assessments.map((a) => {
          const col = tone[a.id] || 'var(--cyan)'
          const locked = a.status === 'locked'
          const done = a.status === 'done'
          return (
            <div key={a.id} className="glass card card-hover" style={{ opacity: locked ? 0.72 : 1 }}>
              <div className="row-between" style={{ marginBottom: 10 }}>
                <div className="row gap-10">
                  <span style={{ width: 38, height: 38, borderRadius: 12, display: 'grid', placeItems: 'center', background: `${col}16`, color: col, border: `1px solid ${col}33` }}>
                    <Icon name={locked ? 'Lock' : done ? 'CheckCircle2' : 'Target'} size={18} />
                  </span>
                  <div>
                    <h3 style={{ fontSize: 15 }}>{a.name}</h3>
                    <div className="tiny dim">
                      {a.questions} questions · {a.minutes} min
                    </div>
                  </div>
                </div>
                {done ? <span className="tag" style={{ color: 'var(--mastery)' }}>{a.score}</span> : locked ? <span className="tag" style={{ color: 'var(--text-3)', borderColor: 'var(--line-strong)', background: 'transparent' }}>Locked</span> : <span className="tag" style={{ color: col }}>Ready</span>}
              </div>
              <p className="small" style={{ color: 'var(--text-3)', marginBottom: 14, lineHeight: 1.55 }}>{a.desc}</p>
              <div className="row-between">
                <span className="tiny dim">{a.note || (done ? `Completed ${a.date}` : '~' + a.minutes + ' minutes')}</span>
                {locked ? (
                  <button className="btn btn-sm btn-outline" disabled>Locked</button>
                ) : done ? (
                  <button className="btn btn-sm btn-outline" onClick={() => navigate('/quiz/detection')}>Retake</button>
                ) : (
                  <button className="btn btn-sm btn-primary" onClick={() => navigate(`/quiz/${a.id.startsWith('module') ? 'module' : a.id}`)}>
                    Start <Icon name="ArrowRight" size={13} />
                  </button>
                )}
              </div>
            </div>
          )
        })}
      </div>

      <div className="glass card">
        <SectionTitle title="Recent attempts" action={<span className="tiny dim">Last 30 days</span>} style={{ marginBottom: 14 }} />
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5, minWidth: 640 }}>
            <thead>
              <tr style={{ color: 'var(--text-3)', textAlign: 'left', fontSize: 11, textTransform: 'uppercase', letterSpacing: '.08em' }}>
                {['Assessment', 'Date', 'Score', 'Class result', 'Violations', 'Time'].map((h) => (
                  <th key={h} style={{ padding: '8px 10px', borderBottom: '1px solid var(--line)', fontWeight: 500 }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(attempts.length
                ? attempts.map((a) => [
                    a.title || a.kind,
                    new Date(a.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
                    `${Math.round((a.score / Math.max(1, a.total)) * 100)}%`,
                    a.zone ? (classes[a.zone]?.name || a.zone) : '—',
                    String(a.strikes || 0),
                    'saved',
                  ])
                : [['No attempts yet', '—', '—', '—', '0', '—']]
              ).map((r) => (
                <tr key={r[0] + r[1]}>
                  <td style={{ padding: '11px 10px', borderBottom: '1px solid var(--line)' }}>{r[0]}</td>
                  <td style={{ padding: '11px 10px', borderBottom: '1px solid var(--line)', color: 'var(--text-3)' }}>{r[1]}</td>
                  <td style={{ padding: '11px 10px', borderBottom: '1px solid var(--line)' }}>{r[2]}</td>
                  <td style={{ padding: '11px 10px', borderBottom: '1px solid var(--line)' }}>
                    <span style={{ color: r[3] === 'Impostor' ? 'var(--impostor)' : r[3] === 'Mastery' ? 'var(--mastery)' : 'var(--blindspot)' }}>{r[3]}</span>
                  </td>
                  <td style={{ padding: '11px 10px', borderBottom: '1px solid var(--line)', color: r[4] === '3' ? 'var(--blindspot)' : 'var(--text-3)' }}>{r[4]}</td>
                  <td style={{ padding: '11px 10px', borderBottom: '1px solid var(--line)', color: 'var(--text-3)' }}>{r[5]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
