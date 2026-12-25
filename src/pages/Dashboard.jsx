import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import ClassEmblem from '../components/ClassEmblem'
import CourseCard from '../components/CourseCard'
import { ClassPill, ProgressBar, Ring, SectionTitle, Stat } from '../components/UI'
import Icon from '../lib/Icon'
import { classes, courses, featured } from '../data/mock'
import { useAuth } from '../lib/useLocalState'
import { api } from '../lib/api'
import { zoneColor } from '../lib/utils'

const dayName = new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })

export default function Dashboard() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const [data, setData] = useState(null)
  const [game, setGame] = useState(null)
  const [failed, setFailed] = useState('')

  useEffect(() => {
    api('/me/overview')
      .then(setData)
      .catch((err) => setFailed(err.message))
    api('/me/gamification')
      .then(setGame)
      .catch(() => setGame(null))
  }, [])

  const me = data?.user || user
  const stats = data?.stats || { accuracy: 0, confidence: 0, calibration: 0, quizzes: 0, lessonsDone: 0, total: 0 }
  const classKey = me?.classKey || 'discovery'
  const cls = classes[classKey] || classes.discovery
  const progress = data?.progress || []
  const cont = progress.filter((c) => c.progress > 0 && c.progress < 100).slice(0, 2)
  const recommended = featured.map((id) => courses.find((c) => c.id === id)).filter(Boolean).slice(0, 4)
  const earned = (game?.overall || []).filter((b) => b.earned).slice(0, 4)
  const xp = me?.xp ?? 0
  const xpPct = Math.min(100, Math.round(((xp % 600) / 600) * 100))
  const focus = (data?.mastery || []).slice(0, 4).map((m) => ({
    topic: m.title || m.skill.split(':')[1] || m.skill,
    mastery: m.value,
    zone: m.value < 40 ? 'blindspot' : m.value < 60 ? 'discovery' : 'mastery',
  }))

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <span className="eyebrow">{dayName}</span>
          <h1>
            Good evening, <span className="grad-text">{(me?.name || 'Learner').split(' ')[0]}</span>
          </h1>
          <p>
            {stats.total
              ? `${stats.total} graded answers so far. Your confidence sits ${stats.confidence}% while your accuracy is ${stats.accuracy}%.`
              : 'Your record is empty. Take the detection quiz to find your class and start your first lesson.'}
          </p>
        </div>
        <div className="row gap-8">
          <button className="btn btn-outline btn-sm" onClick={() => navigate('/assessments')}>
            <Icon name="Target" size={14} /> Assessments
          </button>
          <button className="btn btn-primary btn-sm" onClick={() => navigate(`/learn/${cont[0]?.id || 'python'}`)}>
            <Icon name="Play" size={14} /> Continue learning
          </button>
        </div>
      </div>

      {failed && <div className="callout danger" style={{ marginBottom: 16 }}>{failed}</div>}

      <div className="dash-hero">
        <motion.section className="hero-main glass" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>
          <div className="row" style={{ gap: 8, marginBottom: 14, position: 'relative' }}>
            <ClassPill classKey={classKey} />
            <span className="tag" style={{ color: 'var(--text-3)', borderColor: 'var(--line-strong)', background: 'transparent' }}>
              {cls.approach} path
            </span>
            <span className="tiny dim">{stats.total ? `${stats.total} answers recorded` : 'No data yet'}</span>
          </div>
          <h1 style={{ maxWidth: 480 }}>
            You are right <span style={{ color: cls.color }}>{stats.accuracy}%</span> of the time.<br />
            You <span style={{ color: cls.color }}>believe</span> you are right {stats.confidence}% of the time.
          </h1>
          <p>
            {stats.calibration > 20
              ? `A ${stats.calibration}-point calibration gap. ${cls.approach} closes it with evidence, quick wins and short confidence checks.`
              : 'Accuracy and confidence are close. Keep rating honestly and the tutor will move you up.'}
          </p>
          <div className="hero-actions">
            <button className="btn btn-primary" onClick={() => navigate(`/learn/${cont[0]?.id || 'python'}`)}>
              <Icon name="Zap" size={15} /> Open {cls.approach} session
            </button>
            <button className="btn" onClick={() => navigate('/analysis')}>
              <Icon name="ChartLine" size={15} /> See calibration
            </button>
          </div>

          <div className="stat-strip">
            <div className="stat">
              <div className="v" style={{ color: 'var(--cyan)' }}>{xp.toLocaleString()}</div>
              <div className="l">XP total</div>
            </div>
            <div className="stat">
              <div className="v"><Icon name="TrendingUp" size={15} style={{ color: 'var(--lime)' }} /> {me?.level ?? 1}</div>
              <div className="l">Level</div>
            </div>
            <div className="stat">
              <div className="v" style={{ color: 'var(--discovery)' }}><Icon name="Flame" size={15} /> {me?.streak ?? 0}</div>
              <div className="l">Day streak</div>
            </div>
            <div className="stat">
              <div className="v"><Icon name="Target" size={15} style={{ color: 'var(--magenta)' }} /> {stats.quizzes}</div>
              <div className="l">Assessments</div>
            </div>
          </div>
        </motion.section>

        <motion.section className="emblem-card glass" initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.6, delay: 0.08 }}>
          <div className="row-between" style={{ width: '100%', marginBottom: 4 }}>
            <span className="eyebrow">Current class</span>
            <button className="icon-btn" onClick={() => navigate('/reveal', { state: { classKey } })} title="Replay reveal" aria-label="Replay class reveal" style={{ width: 30, height: 30 }}>
              <Icon name="Maximize2" size={14} />
            </button>
          </div>
          <div className="emblem-wrap">
            <div style={{ position: 'absolute', inset: '10%', borderRadius: '50%', background: `radial-gradient(circle, ${cls.color}22, transparent 68%)` }} />
            <ClassEmblem classKey={classKey} size={232} />
          </div>
          <div className="center" style={{ marginTop: -6 }}>
            <div style={{ fontFamily: 'var(--font-display)', fontSize: 21, letterSpacing: '.18em', textTransform: 'uppercase', color: cls.color }}>
              {cls.name}
            </div>
            <div className="tiny dim" style={{ marginTop: 4, marginBottom: 14 }}>
              {stats.total ? 'Set by your latest assessment' : 'Take the detection quiz to set it'}
            </div>
            <div className="row" style={{ justifyContent: 'center', gap: 16 }}>
              <Ring value={stats.accuracy} size={62} stroke={5} color={cls.color} label={`${stats.accuracy}%`} sub="acc" />
              <Ring value={stats.confidence} size={62} stroke={5} color="var(--text-3)" label={`${stats.confidence}%`} sub="conf" />
              <Ring value={xpPct} size={62} stroke={5} color="var(--cyan)" label={`L${me?.level ?? 1}`} sub="level" />
            </div>
          </div>
        </motion.section>
      </div>

      <div className="grid g2" style={{ marginBottom: 24 }}>
        <div>
          <SectionTitle
            title="Continue learning"
            action={<button className="link" onClick={() => navigate('/courses')}>My courses <Icon name="ArrowRight" size={13} /></button>}
          />
          <div className="col gap-12">
            {(cont.length ? cont : progress.slice(0, 2)).map((c) => (
              <div key={c.id} className="glass card row gap-16" style={{ cursor: 'pointer', padding: 16 }} onClick={() => navigate(`/learn/${c.id}`)} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && navigate(`/learn/${c.id}`)}>
                <div style={{ width: 54, height: 54, borderRadius: 15, display: 'grid', placeItems: 'center', background: `${c.accent}18`, border: `1px solid ${c.accent}44`, color: c.accent, flex: 'none' }}>
                  <Icon name={c.icon} size={24} />
                </div>
                <div className="grow" style={{ minWidth: 0 }}>
                  <div className="row-between">
                    <h3 style={{ fontSize: 14.5 }}>{c.title}</h3>
                    <span className="tiny" style={{ color: c.accent }}>{c.progress}%</span>
                  </div>
                  <div className="tiny dim" style={{ margin: '4px 0 8px' }}>{c.lessonCount} lessons · your saved progress</div>
                  <ProgressBar value={c.progress} className="thin" />
                </div>
                <Icon name="ChevronRight" size={18} style={{ color: 'var(--text-3)' }} />
              </div>
            ))}
            <div className="glass card row gap-16" style={{ padding: 16, borderStyle: 'dashed' }}>
              <div style={{ width: 54, height: 54, borderRadius: 15, display: 'grid', placeItems: 'center', background: 'var(--surface)', color: 'var(--text-3)', flex: 'none' }}>
                <Icon name="Plus" size={22} />
              </div>
              <div className="grow">
                <h3 style={{ fontSize: 14 }}>Add a new course</h3>
                <div className="tiny dim">Explore 50+ adaptive courses</div>
              </div>
              <button className="btn btn-sm btn-outline" onClick={() => navigate('/catalog')}>Explore</button>
            </div>
          </div>
        </div>

        <div>
          <SectionTitle title="Focus areas" action={<span className="tiny dim">Lowest mastery first</span>} />
          <div className="glass card col gap-16">
            {focus.length ? (
              focus.map((f) => (
                <div key={f.topic}>
                  <div className="row-between" style={{ marginBottom: 6 }}>
                    <span className="small" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={{ width: 7, height: 7, borderRadius: 9, background: zoneColor[f.zone], boxShadow: `0 0 9px ${zoneColor[f.zone]}` }} />
                      {f.topic}
                    </span>
                    <span className="tiny" style={{ color: zoneColor[f.zone] }}>{f.mastery}%</span>
                  </div>
                  <div className="bar thin">
                    <i style={{ width: `${f.mastery}%`, background: `linear-gradient(90deg, ${zoneColor[f.zone]}, ${zoneColor[f.zone]}77)`, boxShadow: `0 0 12px ${zoneColor[f.zone]}88` }} />
                  </div>
                  <div className="tiny dim" style={{ marginTop: 5 }}>Bayesian knowledge tracing estimate</div>
                </div>
              ))
            ) : (
              <div className="small dim">Answer your first lesson questions to build a mastery map.</div>
            )}
            <button className="btn btn-sm btn-block btn-outline" onClick={() => navigate('/analysis')}>
              <Icon name="Compass" size={14} /> Open practice plan
            </button>
          </div>
        </div>
      </div>

      <SectionTitle
        title="Recommended for you"
        action={<button className="link" onClick={() => navigate('/catalog')}>All courses <Icon name="ArrowRight" size={13} /></button>}
      />
      <div className="grid g4" style={{ marginBottom: 24 }}>
        {recommended.map((c) => (
          <CourseCard key={c.id} course={c} showProgress={false} />
        ))}
      </div>

      <div className="grid g3">
        <div className="glass card">
          <SectionTitle title="Recent activity" style={{ marginBottom: 14 }} />
          <div className="col gap-12">
            {(data?.activity || []).length ? (
              data.activity.map((a) => (
                <div key={a.id} className="row" style={{ alignItems: 'flex-start', gap: 11 }}>
                  <div style={{ width: 30, height: 30, borderRadius: 9, display: 'grid', placeItems: 'center', background: `${a.tone}18`, color: a.tone, flex: 'none' }}>
                    <Icon name={a.kind === 'quiz' ? 'Target' : a.kind === 'lesson' ? 'CheckCircle2' : a.kind === 'upload' ? 'Upload' : 'Sparkles'} size={14} />
                  </div>
                  <div className="grow" style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 12.5, fontWeight: 500 }}>{a.title}</div>
                    <div className="tiny dim">{a.meta}</div>
                  </div>
                  <span className="tiny dim nowrap">{new Date(a.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span>
                </div>
              ))
            ) : (
              <div className="small dim">No activity yet.</div>
            )}
          </div>
        </div>

        <div className="glass card">
          <SectionTitle title="Badges" action={<button className="link" onClick={() => navigate('/badges')}>All <Icon name="ArrowRight" size={13} /></button>} style={{ marginBottom: 14 }} />
          <div className="grid" style={{ gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            {earned.map((b) => (
              <div key={b.id} className="center" style={{ padding: '12px 8px', borderRadius: 13, border: '1px solid var(--line)', background: 'var(--surface)' }}>
                <div style={{ width: 40, height: 40, margin: '0 auto 8px', borderRadius: 12, display: 'grid', placeItems: 'center', background: `${b.color}16`, color: b.color, boxShadow: `0 0 20px -8px ${b.color}` }}>
                  <Icon name={b.icon} size={19} />
                </div>
                <div style={{ fontSize: 11.5, fontWeight: 600 }}>{b.name}</div>
                <div className="tiny dim">Earned</div>
              </div>
            ))}
            {!earned.length && <div className="small dim" style={{ gridColumn: '1 / -1' }}>No badge yet. Answer a question to earn First Spark.</div>}
          </div>
        </div>

        <div className="glass card" style={{ position: 'relative', overflow: 'hidden', background: 'linear-gradient(150deg, rgba(79,70,229,.06), rgba(139,92,246,.05))' }}>
          <div className="row" style={{ gap: 12, marginBottom: 12 }}>
            <span className="mt-orb" style={{ width: 46, height: 46 }} />
            <div>
              <div className="strong" style={{ fontSize: 14 }}>MT is ready</div>
              <div className="tiny dim">Knows your class and weak topics</div>
            </div>
          </div>
          <p className="small" style={{ color: 'var(--text-2)', lineHeight: 1.6 }}>
            {focus[0]
              ? `Your weakest estimate is ${focus[0].topic} at ${focus[0].mastery}%. Want a four-step rebuild, or a quick quiz first?`
              : 'No weak areas recorded yet. Start a lesson and I will track every answer.'}
          </p>
          <div className="row gap-8" style={{ marginTop: 16 }}>
            <button className="btn btn-primary btn-sm grow" onClick={() => navigate(`/learn/${cont[0]?.id || 'python'}`)}>
              <Icon name="Sparkles" size={14} /> Start with MT
            </button>
            <button className="btn btn-sm btn-outline" onClick={() => navigate('/assessments')}>
              <Icon name="Target" size={14} />
            </button>
          </div>
        </div>
      </div>
      {stats.lessonsDone > 0 && (
        <div style={{ marginTop: 18 }}>
          <Stat label="Lessons finished" value={String(stats.lessonsDone)} icon="BookOpenCheck" />
        </div>
      )}
    </div>
  )
}
