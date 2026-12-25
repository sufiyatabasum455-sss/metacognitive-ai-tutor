import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import NeuralBackground from '../components/NeuralBackground'
import ClassEmblem from '../components/ClassEmblem'
import { Logo, ProgressBar } from '../components/UI'
import Icon from '../lib/Icon'
import { api } from '../lib/api'
import { useAuth } from '../lib/useLocalState'

/* MT's own tour of the app. A new account sees it once, then the detection exam unlocks everything. */
const tour = [
  {
    icon: 'Sparkles',
    title: 'I am MT, your tutor',
    text: 'I watch how you answer, not only what you answer. Correct and sure, correct and unsure, wrong and sure, or still exploring — each one is a different class.',
    route: '/dashboard',
  },
  {
    icon: 'Compass',
    title: 'Explore Courses',
    text: 'Eight full tracks. Every course has 10 lessons and more than 100 questions, from basic to advanced. The order follows your class algorithm.',
    route: '/catalog',
  },
  {
    icon: 'UploadCloud',
    title: 'Your own material',
    text: 'Drop a PDF, a scanned page, a photo or a Word file. I read the text with OCR, split it into topics and write questions in your class style.',
    route: '/upload',
  },
  {
    icon: 'Target',
    title: 'Assessments',
    text: 'The class detection exam comes first. After that you can take the confirmation quiz, module checks and the Total Reign gauntlet.',
    route: '/assessments',
  },
  {
    icon: 'ChartLine',
    title: 'Learning Analysis',
    text: 'See where your confidence and your accuracy drift apart. That gap is where the real learning happens.',
    route: '/analysis',
  },
  {
    icon: 'Award',
    title: 'Badges and achievements',
    text: 'Thirty-six badges in four tiers. Every lesson, quiz and upload is a chance to unlock one.',
    route: '/badges',
  },
]

export default function Onboarding() {
  const { user, updateUser } = useAuth()
  const navigate = useNavigate()
  const [phase, setPhase] = useState(user?.onboardingDone ? 'ready' : 'welcome')
  const [step, setStep] = useState(0)
  const [burst, setBurst] = useState(false)

  const name = user?.name?.split(' ')[0] || 'Learner'
  const current = tour[step]
  const pct = useMemo(() => Math.round(((step + 1) / tour.length) * 100), [step])

  useEffect(() => {
    if (user?.detectionDone) navigate('/dashboard', { replace: true })
  }, [user?.detectionDone, navigate])

  useEffect(() => {
    if (phase !== 'welcome') return
    const a = setTimeout(() => setBurst(true), 600)
    const b = setTimeout(() => setPhase('tour'), 2600)
    return () => {
      clearTimeout(a)
      clearTimeout(b)
    }
  }, [phase])

  const finish = async (go) => {
    try {
      const res = await api('/me/onboarding', { method: 'POST' })
      if (res.user) updateUser(res.user)
    } catch {
      /* the exam gate still works from the server flag */
    }
    if (go === 'exam') navigate('/quiz/detection')
  }

  return (
    <div className="onboard">
      <NeuralBackground density={1.25} opacity={0.6} />
      <span className="orb-glow" style={{ width: 520, height: 520, top: '-8%', left: '50%', transform: 'translateX(-50%)', background: 'rgba(79,70,229,.14)' }} />
      <span className="orb-glow" style={{ width: 380, height: 380, bottom: '-6%', right: '-4%', background: 'rgba(147,51,234,.12)', animationDelay: '-7s' }} />

      <div className="onboard-top">
        <Logo />
        <button className="btn btn-ghost btn-sm" onClick={() => finish('exam')}>
          Skip the tour <Icon name="ArrowRight" size={14} />
        </button>
      </div>

        {phase === 'welcome' && (
          <motion.div
            key="welcome"
            className="onboard-center"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, scale: 1.04 }}
            transition={{ duration: 0.6 }}
          >
            <motion.div
              className="onboard-emblem"
              initial={{ scale: 0.4, rotate: -20, opacity: 0 }}
              animate={{ scale: burst ? 1 : 0.9, rotate: 0, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 90, damping: 12 }}
            >
              <ClassEmblem classKey="discovery" size={250} />
              {burst && (
                <motion.span
                  className="onboard-burst"
                  initial={{ scale: 0.4, opacity: 0.9 }}
                  animate={{ scale: 2.6, opacity: 0 }}
                  transition={{ duration: 1.4, ease: 'easeOut' }}
                />
              )}
            </motion.div>
            <motion.h1
              className="onboard-title"
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.5, duration: 0.6 }}
            >
              Welcome, <span className="grad-text">{name}</span>
            </motion.h1>
            <motion.p
              className="onboard-sub"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.8, duration: 0.6 }}
            >
              Your lab is ready. I am MT. In a moment I will show you every room.
            </motion.p>
            <motion.div
              className="onboard-rings"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 1 }}
            >
              <i /><i /><i />
            </motion.div>
          </motion.div>
        )}

        {phase === 'tour' && (
          <motion.div
            key="tour"
            className="onboard-tour"
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -18 }}
            transition={{ duration: 0.45 }}
          >
            <div className="glass onboard-spot">
              <div className="onboard-step-tag">
                <span className="mt-orb" style={{ width: 26, height: 26 }} />
                MT guide · {step + 1} of {tour.length}
              </div>
              <motion.div
                key={current.title}
                className="onboard-card"
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.3 }}
              >
                <span className="onboard-icon"><Icon name={current.icon} size={22} /></span>
                <div>
                  <h2>{current.title}</h2>
                  <p>{current.text}</p>
                </div>
              </motion.div>

              <div className="onboard-dots">
                {tour.map((t, i) => (
                  <button
                    key={t.title}
                    className={i === step ? 'on' : i < step ? 'done' : ''}
                    onClick={() => setStep(i)}
                    aria-label={`Step ${i + 1}: ${t.title}`}
                  />
                ))}
              </div>

              <div className="onboard-actions">
                <button className="btn btn-ghost btn-sm" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0}>
                  <Icon name="ChevronLeft" size={14} /> Back
                </button>
                <span className="tiny dim">{pct}%</span>
                {step < tour.length - 1 ? (
                  <button className="btn btn-primary btn-sm" onClick={() => setStep((s) => s + 1)}>
                    Next <Icon name="ArrowRight" size={14} />
                  </button>
                ) : (
                  <button className="btn btn-primary btn-sm" onClick={() => setPhase('ready')}>
                    Finish <Icon name="Check" size={14} />
                  </button>
                )}
              </div>
              <ProgressBar value={pct} className="thin" />
            </div>

            <div className="onboard-preview glass" aria-hidden="true">
              <div className="onboard-preview-bar">
                <span /><span /><span />
                <em>{current.route}</em>
              </div>
              <div className="onboard-preview-body">
                <span className="onboard-preview-icon"><Icon name={current.icon} size={30} /></span>
                <div className="onboard-preview-lines">
                  <i style={{ width: '62%' }} />
                  <i style={{ width: '84%' }} />
                  <i style={{ width: '48%' }} />
                </div>
                <div className="onboard-preview-tiles">
                  <span /><span /><span />
                </div>
              </div>
            </div>
          </motion.div>
        )}

        {phase === 'ready' && (
          <motion.div
            key="ready"
            className="onboard-center"
            initial={{ opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.4 }}
          >
            <div className="glass onboard-ready">
              <span className="onboard-icon big"><Icon name="LockOpen" size={26} /></span>
              <span className="eyebrow" style={{ color: 'var(--lime)' }}>One step left</span>
              <h2 style={{ fontSize: 26, margin: '8px 0 10px' }}>Find your class</h2>
              <p style={{ color: 'var(--text-2)', maxWidth: 480 }}>
                The class detection exam has <b>10 questions</b>. Rate your confidence on each one, because that is what
                separates a true gap from a blind spot. Everything else unlocks after you submit.
              </p>
              <div className="onboard-list">
                {[
                  ['Target', '10 questions, basic to advanced'],
                  ['Gauge', 'Confidence on every question'],
                  ['Timer', '10 minutes, one clock'],
                  ['Unlock', 'Courses, uploads, badges and analysis'],
                ].map(([icon, text]) => (
                  <div key={text} className="row gap-10">
                    <span style={{ color: 'var(--cyan)' }}><Icon name={icon} size={15} /></span>
                    <span className="small" style={{ color: 'var(--text-2)' }}>{text}</span>
                  </div>
                ))}
              </div>
              <button className="btn btn-primary btn-lg btn-block" style={{ marginTop: 20 }} onClick={() => finish('exam')}>
                <Icon name="Play" size={16} /> Start the class detection exam
              </button>
              <p className="tiny dim center" style={{ marginTop: 10 }}>The tour runs again from Settings if you want to see it.</p>
            </div>
          </motion.div>
        )}
    </div>
  )
}
