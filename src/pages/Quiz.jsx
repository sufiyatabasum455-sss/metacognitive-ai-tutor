import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import Icon from '../lib/Icon'
import { Logo, ProgressBar, Ring } from '../components/UI'
import { classes } from '../data/mock'
import { fmtTime, zoneColor } from '../lib/utils'
import { api } from '../lib/api'
import { celebrateResponse } from '../lib/celebrate'
import { useAuth } from '../lib/useLocalState'
import NeuralBackground from '../components/NeuralBackground'

const config = {
  detection: { title: 'Class Detection', kind: 'Quiz 1', timer: 'global', minutes: 10, qCount: 10, accent: '#4f46e5', blurb: 'Ten questions, basic to advanced. Answer as you normally would, and rate your confidence on every question. Submitting unlocks the rest of the app.' },
  confirmation: { title: 'Class Confirmation', kind: 'Quiz 2', timer: 'perq', minutes: 12, qCount: 10, accent: '#3b82f6', blurb: 'Harder mix, per-question clock. Your final class comes from both quizzes.' },
  reign: { title: 'Total Reign', kind: 'Quiz 3', timer: 'perq', minutes: 9, qCount: 8, accent: '#16a34a', blurb: 'Extra-hard only. Pass for the Total Reign title.' },
  module: { title: 'Module Assessment', kind: 'Module quiz', timer: 'global', minutes: 20, qCount: 10, accent: '#8b5cf6', blurb: 'Fresh questions each attempt. Proctored like every graded assessment.' },
}

const confidenceLabels = ['Guess', 'Unsure', 'Maybe', 'Fairly sure', 'Certain']

export default function Quiz() {
  const { kind = 'detection' } = useParams()
  const cfg = config[kind] || config.detection
  const navigate = useNavigate()
  const { user, updateUser } = useAuth()

  const [phase, setPhase] = useState('intro')
  const [attemptId, setAttemptId] = useState(null)
  const [items, setItems] = useState([])
  const [index, setIndex] = useState(0)
  const [answers, setAnswers] = useState({})
  const [confidences, setConfidences] = useState({})
  const [strikes, setStrikes] = useState(0)
  const [warn, setWarn] = useState(false)
  const [left, setLeft] = useState(cfg.minutes * 60)
  const [qLeft, setQLeft] = useState(45)
  const [results, setResults] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [attemptInfo, setAttemptInfo] = useState(null)

  const startedRef = useRef(0)

  useEffect(() => {
    api(`/assessments/${kind}/status`).then(setAttemptInfo).catch(() => setAttemptInfo(null))
  }, [kind])
  const qStartRef = useRef(0)
  const lockedRef = useRef(false)
  const sentRef = useRef(new Set())

  const q = items[index]
  const total = items.length
  const answeredCount = Object.keys(answers).length

  const sendCurrent = useCallback(
    async (choice, confidence) => {
      if (!q) return
      if (sentRef.current.has(q.id)) return
      const seconds = Math.max(1, Math.round((Date.now() - qStartRef.current) / 1000))
      sentRef.current.add(q.id)
      try {
        await api(`/assessments/${attemptId}/answer`, {
          method: 'POST',
          body: { questionId: q.id, choice: choice ?? -1, confidence: confidence || 3, seconds },
        })
      } catch (err) {
        setError(err.message)
      }
    },
    [q, attemptId]
  )

  const submit = useCallback(
    async (strikeCount) => {
      if (lockedRef.current) return
      lockedRef.current = true
      if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {})
      setBusy(true)
      try {
        const res = await api(`/assessments/${attemptId}/submit`, { method: 'POST', body: { strikes: strikeCount ?? strikes } })
        /* A submitted detection exam must unlock the app in this tab at once. */
        if (res.user) updateUser(res.user)
        celebrateResponse(res)
        setResults(res)
        setPhase('done')
      } catch (err) {
        setError(err.message)
        setPhase('done')
      } finally {
        setBusy(false)
      }
    },
    [attemptId, strikes, updateUser]
  )

  const start = async () => {
    setBusy(true)
    setError('')
    try {
      const res = await api(`/assessments/${kind}/start`, { method: 'POST' })
      setAttemptId(res.attemptId)
      setItems(res.questions)
      setIndex(0)
      setAnswers({})
      setConfidences({})
      setLeft((res.minutes || cfg.minutes) * 60)
      setQLeft(45)
      setStrikes(0)
      setResults(null)
      sentRef.current = new Set()
      setPhase('active')
      if (res.attemptsUsed !== undefined) setAttemptInfo({ kind, used: res.attemptsUsed, left: res.attemptsLeft, max: 3 })
      startedRef.current = Date.now()
      qStartRef.current = Date.now()
      try {
        const p = document.documentElement.requestFullscreen?.()
        if (p && p.catch) p.catch(() => {})
      } catch {
        /* fullscreen may be blocked */
      }
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  /* global timer */
  useEffect(() => {
    if (phase !== 'active' || cfg.timer !== 'global') return
    const id = setInterval(() => {
      setLeft((v) => {
        if (v <= 1) {
          clearInterval(id)
          submit()
          return 0
        }
        return v - 1
      })
    }, 1000)
    return () => clearInterval(id)
  }, [phase, cfg.timer, submit])

  /* per-question timer: auto-save the current answer and move on */
  useEffect(() => {
    if (phase !== 'active' || cfg.timer !== 'perq') return
    setQLeft(45)
    const id = setInterval(() => {
      setQLeft((v) => {
        if (v <= 1) {
          clearInterval(id)
          sendCurrent(answers[q?.id], 3)
          if (index < items.length - 1) setIndex((i) => i + 1)
          else submit()
          return 0
        }
        return v - 1
      })
    }, 1000)
    return () => clearInterval(id)
  }, [phase, index, cfg.timer, items.length, submit, sendCurrent, answers, q?.id])

  useEffect(() => {
    qStartRef.current = Date.now()
    setQLeft(45)
  }, [index, phase])

  /* proctoring: leave fullscreen or change tab = strike */
  useEffect(() => {
    if (phase !== 'active') return
    const strike = () => {
      setStrikes((s) => {
        const next = s + 1
        if (next >= 3) {
          lockedRef.current = true
          setPhase('dq')
          if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {})
        } else {
          setWarn(true)
        }
        return next
      })
    }
    const onFs = () => {
      if (!document.fullscreenElement && !lockedRef.current) strike()
    }
    const onVis = () => {
      if (document.hidden && !lockedRef.current) strike()
    }
    document.addEventListener('fullscreenchange', onFs)
    document.addEventListener('visibilitychange', onVis)
    return () => {
      document.removeEventListener('fullscreenchange', onFs)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [phase])

  const resume = () => {
    setWarn(false)
    try {
      const p = document.documentElement.requestFullscreen?.()
      if (p && p.catch) p.catch(() => {})
    } catch {
      /* ignore */
    }
  }

  const pick = (i) => {
    if (!q || phase !== 'active') return
    setAnswers((a) => ({ ...a, [q.id]: i }))
  }

  const pickConfidence = (n) => {
    if (!q) return
    setConfidences((c) => ({ ...c, [q.id]: n }))
  }

  const goNext = async () => {
    if (!q) return
    await sendCurrent(answers[q.id], confidences[q.id])
    if (index < items.length - 1) setIndex((i) => i + 1)
    else submit()
  }

  const accent = cfg.accent
  const timeWarn = left < 60
  const perqWarn = qLeft < 12
  const chosen = q ? answers[q.id] : undefined
  const conf = q ? confidences[q.id] : undefined
  const ready = chosen !== undefined && !!conf

  const zones = useMemo(() => {
    if (results) return results.zones
    const z = { mastery: 0, impostor: 0, blindspot: 0, discovery: 0 }
    return z
  }, [results])

  if (phase === 'intro') {
    return (
      <div className="quiz-shell" style={{ justifyContent: 'center', alignItems: 'center', padding: 20 }}>
        <NeuralBackground density={0.7} opacity={0.5} />
        <span className="orb-glow" style={{ width: 420, height: 420, top: '10%', left: '5%', background: `${accent}18` }} />
        <motion.div className="glass" style={{ maxWidth: 620, width: '100%', padding: 34, position: 'relative', zIndex: 3 }} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}>
          <div className="row-between" style={{ marginBottom: 24 }}>
            <Logo />
            <button className="btn btn-ghost btn-sm" onClick={() => navigate(user?.detectionDone ? '/assessments' : '/onboarding')}>Exit</button>
          </div>
          <span className="tag" style={{ color: accent }}>{cfg.kind}</span>
          <h1 style={{ fontSize: 30, margin: '14px 0 10px' }}>{cfg.title}</h1>
          <p style={{ color: 'var(--text-2)', marginBottom: 22 }}>{cfg.blurb}</p>

          <div className="grid g2" style={{ gap: 10, marginBottom: 20 }}>
            {[
              { i: 'HelpCircle', t: `${cfg.qCount || 10} questions`, s: 'Mixed difficulty' },
              { i: 'Timer', t: cfg.timer === 'global' ? `${cfg.minutes} min total` : '45s per question', s: 'Visible clock' },
              { i: 'MonitorCheck', t: 'Fullscreen required', s: '3 strikes = disqualification' },
              { i: 'Gauge', t: 'Confidence on every question', s: 'Counts in your class result' },
            ].map((x) => (
              <div key={x.t} className="row gap-10" style={{ padding: 11, borderRadius: 12, background: 'var(--surface)', border: '1px solid var(--line)' }}>
                <Icon name={x.i} size={16} style={{ color: accent, flex: 'none' }} />
                <div>
                  <div style={{ fontSize: 12.5, fontWeight: 500 }}>{x.t}</div>
                  <div className="tiny dim">{x.s}</div>
                </div>
              </div>
            ))}
          </div>

          <div className="callout warn" style={{ marginBottom: 20 }}>
            Leaving fullscreen or changing tab counts as a strike. Three strikes void this attempt.
          </div>

          {attemptInfo && (
            <div className="callout" style={{ marginBottom: 14 }}>
              Attempts used: {attemptInfo.used} of {attemptInfo.max}. {attemptInfo.left} attempt{attemptInfo.left === 1 ? '' : 's'} left.
            </div>
          )}

          {error && <div className="callout danger" style={{ marginBottom: 14 }}>{error}</div>}

          <button className="btn btn-primary btn-lg btn-block" onClick={start} disabled={busy || attemptInfo?.left === 0}>
            <Icon name="Maximize2" size={16} /> {busy ? 'Preparing questions…' : attemptInfo?.left === 0 ? 'No attempts left' : 'Enter fullscreen & start'}
          </button>
          <p className="tiny dim center" style={{ marginTop: 12 }}>
            Answers and timing are graded on the server. Nothing is revealed until you submit.
          </p>
        </motion.div>
      </div>
    )
  }

  if (phase === 'dq') {
    return (
      <div className="quiz-shell" style={{ placeItems: 'center', display: 'grid', justifyContent: 'center' }}>
        <NeuralBackground density={0.5} opacity={0.4} />
        <motion.div className="glass" style={{ maxWidth: 520, padding: 36, textAlign: 'center', position: 'relative', zIndex: 3, borderColor: 'rgba(220,38,38,.3)' }} initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }}>
          <div className="callout danger" style={{ width: 74, height: 74, borderRadius: '50%', display: 'grid', placeItems: 'center', margin: '0 auto 18px', padding: 0, background: 'rgba(220,38,38,.08)' }}>
            <Icon name="ShieldX" size={32} style={{ color: 'var(--blindspot)' }} />
          </div>
          <h1 style={{ fontSize: 27, color: 'var(--blindspot)', letterSpacing: '.06em' }}>DISQUALIFIED</h1>
          <p style={{ color: 'var(--text-2)', margin: '10px 0 22px' }}>
            Three proctoring strikes. This attempt is void, and the questions will be new on the retake.
          </p>
          <div className="grid g2" style={{ gap: 8, marginBottom: 22 }}>
            <div className="stat"><div className="v">{strikes}</div><div className="l">Strikes</div></div>
            <div className="stat"><div className="v">{answeredCount}</div><div className="l">Answered</div></div>
          </div>
          <div className="row gap-8" style={{ justifyContent: 'center' }}>
            <button className="btn btn-primary" onClick={() => navigate('/assessments')}>
              <Icon name="RotateCcw" size={15} /> Retake rules
            </button>
            <button className="btn btn-outline" onClick={() => navigate('/dashboard')}>Dashboard</button>
          </div>
        </motion.div>
      </div>
    )
  }

  if (phase === 'done') {
    if (!results) {
      return (
        <div className="quiz-shell" style={{ placeItems: 'center', display: 'grid' }}>
          <motion.div className="glass" style={{ maxWidth: 520, padding: 32, textAlign: 'center', zIndex: 3 }}>
            <h2 style={{ fontSize: 22, marginBottom: 8 }}>Could not submit</h2>
            <p style={{ color: 'var(--text-2)', marginBottom: 18 }}>{error || 'The attempt was not saved.'}</p>
            <button className="btn btn-primary" onClick={() => navigate('/assessments')}>Back to assessments</button>
          </motion.div>
        </div>
      )
    }
    const cls = classes[results.zone] || classes.discovery
    return (
      <div style={{ minHeight: '100vh', position: 'relative', overflowX: 'hidden' }}>
        <NeuralBackground density={0.6} opacity={0.4} />
        <div className="page" style={{ position: 'relative', zIndex: 2, maxWidth: 1000 }}>
          <div className="row-between" style={{ marginBottom: 24 }}>
            <Logo />
            <button className="btn btn-ghost btn-sm" onClick={() => navigate('/dashboard')}><Icon name="X" size={14} /> Close</button>
          </div>

          <motion.div className="glass" style={{ padding: 30, borderRadius: 'var(--radius-lg)', marginBottom: 18 }} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }}>
            <div className="row wrap gap-24" style={{ alignItems: 'center' }}>
              <Ring value={results.accuracy} size={132} stroke={9} color={accent} label={`${results.accuracy}%`} sub="accuracy" />
              <div className="grow" style={{ minWidth: 240 }}>
                <span className="eyebrow">Assessment submitted · {results.title}</span>
                <h1 style={{ fontSize: 28, margin: '8px 0 8px' }}>
                  {results.correct} of {results.total} correct
                </h1>
                <p style={{ color: 'var(--text-2)', maxWidth: 480 }}>
                  You averaged <strong style={{ color: 'var(--text)' }}>{results.avgTime}s</strong> per question against an
                  expected <strong style={{ color: 'var(--text)' }}>{results.avgExpected}s</strong>. Mean confidence:{' '}
                  <strong style={{ color: 'var(--text)' }}>{results.avgConf}%</strong>.
                </p>
                <div className="row gap-8" style={{ marginTop: 16, flexWrap: 'wrap' }}>
                  <span className="tag" style={{ color: cls.color }}>{results.kind === 'module' ? 'Result' : 'Provisional'} · {cls.name}</span>
                  <span className="tag" style={{ color: 'var(--text-2)', borderColor: 'var(--line-strong)', background: 'transparent' }}>
                    {strikes} proctor strikes
                  </span>
                </div>
              </div>
            </div>
          </motion.div>

          <div className="grid g2" style={{ marginBottom: 18 }}>
            <div className="glass card">
              <h3 style={{ fontSize: 14, marginBottom: 14 }}>Where your answers landed</h3>
              <div className="col gap-12">
                {Object.entries(zones).map(([z, count]) => (
                  <div key={z}>
                    <div className="row-between tiny" style={{ marginBottom: 5 }}>
                      <span style={{ color: zoneColor[z], textTransform: 'capitalize' }}>{z === 'blindspot' ? 'Blind Spot' : z}</span>
                      <span className="dim">{count} questions</span>
                    </div>
                    <div className="bar thin">
                      <i style={{ width: `${(count / Math.max(1, results.total)) * 100}%`, background: zoneColor[z], boxShadow: `0 0 12px ${zoneColor[z]}` }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="glass card">
              <h3 style={{ fontSize: 14, marginBottom: 14 }}>Confidence per question</h3>
              <div className="col gap-9" style={{ gap: 9 }}>
                {results.rows.slice(0, 6).map((r, i) => (
                  <div key={r.id} className="row gap-10">
                    <span className="tiny dim" style={{ width: 40 }}>Q{i + 1}</span>
                    <div className="bar thin grow"><i style={{ width: `${r.confidence}%`, background: zoneColor[r.zone], boxShadow: `0 0 10px ${zoneColor[r.zone]}` }} /></div>
                    <span className="tiny nowrap" style={{ color: 'var(--text-3)', width: 78, textAlign: 'right' }}>{r.reported}/5 · {r.seconds}s</span>
                  </div>
                ))}
              </div>
              <p className="tiny dim" style={{ marginTop: 12 }}>Bar length is your combined confidence and speed score.</p>
            </div>
          </div>

          <div className="glass card" style={{ marginBottom: 18 }}>
            <h3 style={{ fontSize: 14, marginBottom: 12 }}>Answer review</h3>
            <div className="col gap-10">
              {results.rows.map((r, i) => (
                <div key={r.id} style={{ padding: 12, borderRadius: 12, background: 'var(--surface)', border: '1px solid var(--line)' }}>
                  <div className="row-between" style={{ marginBottom: 6 }}>
                    <span className="small" style={{ fontWeight: 500 }}>Q{i + 1} · {r.text}</span>
                    <span className="tiny nowrap" style={{ color: r.isCorrect ? 'var(--mastery)' : 'var(--blindspot)' }}>
                      {r.isCorrect ? 'correct' : 'wrong'} · {r.reported}/5
                    </span>
                  </div>
                  <div className="tiny dim" style={{ lineHeight: 1.6 }}>
                    Your answer: {r.choice >= 0 && r.options?.[r.choice] ? r.options[r.choice] : 'not answered'}
                    {!r.isCorrect && r.correctIndex !== null ? ` · Correct: ${r.options?.[r.correctIndex]}` : ''}
                  </div>
                  {r.explanation && <div className="tiny" style={{ color: 'var(--text-2)', marginTop: 6 }}>{r.explanation}</div>}
                </div>
              ))}
            </div>
          </div>

          <div className="glass card" style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap', background: `linear-gradient(120deg, ${accent}14, transparent)` }}>
            <div style={{ flex: 1, minWidth: 220 }}>
              <div className="strong" style={{ marginBottom: 4 }}>Ready for the reveal?</div>
              <div className="tiny dim">See your full zone breakdown and your personalised path.</div>
            </div>
            <button className="btn btn-outline" onClick={() => navigate(`/quiz/${kind}`)}><Icon name="RotateCcw" size={14} /> Retake</button>
            <button className="btn btn-primary" onClick={() => navigate('/reveal', { state: { classKey: results.zone, zones: results.zones, from: results.title } })}>
              <Icon name="Sparkles" size={15} /> Reveal my class
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="quiz-shell">
      <NeuralBackground density={0.5} opacity={0.35} />
      <div className="quiz-top">
        <div className="row gap-12">
          <Logo compact size={34} />
          <div>
            <div style={{ fontFamily: 'var(--font-display)', fontSize: 14, fontWeight: 600 }}>{cfg.title}</div>
            <div className="tiny dim">
              {cfg.kind} · question {index + 1} of {total}
            </div>
          </div>
        </div>

        <div className="row gap-8">
          <span className={`timer ${(cfg.timer === 'global' ? timeWarn : perqWarn) ? 'danger' : ''}`} aria-live="polite">
            <Icon name="Timer" size={14} />
            {cfg.timer === 'global' ? fmtTime(left) : fmtTime(qLeft)}
          </span>
          <button className="btn btn-ghost btn-sm" onClick={() => submit()} disabled={busy} title="Submit and leave">
            <Icon name="LogOut" size={14} /> Submit
          </button>
        </div>
      </div>

      <div className="quiz-body">
        <div className="quiz-inner">
          <div className="row-between" style={{ marginBottom: 16 }}>
            <div className="q-progress" aria-hidden="true">
              {items.map((it, i) => (
                <span key={it.id} className={`q-dot ${answers[it.id] !== undefined ? 'done' : ''} ${i === index ? 'now' : ''}`} />
              ))}
            </div>
            <span className="tiny dim">{answeredCount}/{total} answered · {strikes}/3 strikes</span>
          </div>

          <AnimatePresence mode="wait">
            <motion.div key={q?.id} className="q-card glass" initial={{ opacity: 0, x: 22 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -22 }} transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}>
              <div className="row-between">
                <span className="tag" style={{ color: q?.difficulty === 'hard' ? 'var(--blindspot)' : q?.difficulty === 'medium' ? 'var(--discovery)' : 'var(--mastery)' }}>
                  {q?.difficulty}
                </span>
                <span className="tiny dim">Q{String(index + 1).padStart(2, '0')}</span>
              </div>

              <h2 className="q-text">{q?.text}</h2>

              <div className="options" role="radiogroup" aria-label="Answer options">
                {q?.options.map((opt, i) => (
                  <button
                    key={i}
                    className={`option ${chosen === i ? 'sel' : ''}`}
                    onClick={() => pick(i)}
                    role="radio"
                    aria-checked={chosen === i}
                  >
                    <span className="key">{String.fromCharCode(65 + i)}</span>
                    <span style={{ flex: 1, whiteSpace: 'pre-wrap', textAlign: 'left' }}>{opt}</span>
                    {chosen === i && <Icon name="Check" size={16} style={{ color: 'var(--cyan)' }} />}
                  </button>
                ))}
              </div>

              <div style={{ marginTop: 18, padding: 14, borderRadius: 13, background: 'var(--surface)', border: '1px solid var(--line)' }}>
                <div className="row-between" style={{ marginBottom: 9 }}>
                  <span className="small" style={{ fontWeight: 500 }}>How sure are you?</span>
                  <span className="tiny dim">{conf ? confidenceLabels[conf - 1] : 'Required on every question'}</span>
                </div>
                <div className="row gap-6" role="radiogroup" aria-label="Confidence rating">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      className={`chip ${conf === n ? 'active' : ''}`}
                      onClick={() => pickConfidence(n)}
                      role="radio"
                      aria-checked={conf === n}
                      aria-label={`${n} of 5, ${confidenceLabels[n - 1]}`}
                      style={{ width: 40, justifyContent: 'center' }}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>

              <div className="row-between" style={{ marginTop: 24 }}>
                <button className="btn btn-outline" onClick={() => setIndex((i) => Math.max(0, i - 1))} disabled={index === 0}>
                  <Icon name="ArrowLeft" size={14} /> Previous
                </button>
                <div className="row gap-8">
                  {index < total - 1 ? (
                    <button className="btn btn-primary" onClick={goNext} disabled={!ready || busy}>
                      Next question <Icon name="ArrowRight" size={14} />
                    </button>
                  ) : (
                    <button className="btn btn-primary" onClick={() => submit()} disabled={busy}>
                      <Icon name="CheckCheck" size={15} /> {busy ? 'Submitting…' : 'Submit quiz'}
                    </button>
                  )}
                </div>
              </div>

              {!ready && (
                <p className="tiny dim" style={{ marginTop: 10 }}>
                  Select an answer and a confidence rating to continue.
                </p>
              )}
              {error && <div className="callout danger" style={{ marginTop: 12 }}>{error}</div>}

              <ProgressBar value={((index + 1) / Math.max(1, total)) * 100} className="thin" />
            </motion.div>
          </AnimatePresence>

          <p className="tiny dim center" style={{ marginTop: 16 }}>
            Answer at your natural pace. Speed is measured, not encouraged.
          </p>
        </div>
      </div>

      <AnimatePresence>
        {warn && (
          <motion.div className="strike-modal" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <motion.div className="strike-card glass" initial={{ scale: 0.94, y: 12 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.96 }}>
              <div className="icon"><Icon name="TriangleAlert" size={30} /></div>
              <div className="eyebrow" style={{ color: 'var(--blindspot)' }}>Proctoring warning</div>
              <h2 style={{ fontSize: 26, margin: '8px 0 10px' }}>Warning {strikes} / 3</h2>
              <p style={{ color: 'var(--text-2)', marginBottom: 22 }}>
                You left the assessment window. The quiz must stay in fullscreen with this tab active. Strike three
                voids the attempt.
              </p>
              <div className="row gap-8" style={{ justifyContent: 'center' }}>
                <button className="btn btn-primary" onClick={resume}><Icon name="Maximize2" size={15} /> Return to fullscreen</button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
