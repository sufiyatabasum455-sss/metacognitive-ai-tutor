import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import NeuralBackground from '../components/NeuralBackground'
import ClassEmblem from '../components/ClassEmblem'
import { Logo } from '../components/UI'
import Icon from '../lib/Icon'
import { useAuth } from '../lib/useLocalState'

const strengthOf = (p) => {
  let s = 0
  if (p.length >= 8) s++
  if (/[A-Z]/.test(p)) s++
  if (/[0-9]/.test(p)) s++
  if (/[^A-Za-z0-9]/.test(p)) s++
  return s
}

export default function Signup() {
  const step = 'form'
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [agree, setAgree] = useState(false)
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const { signUp } = useAuth()
  const navigate = useNavigate()
  const strength = useMemo(() => strengthOf(password), [password])
  const strengthColor = ['var(--blindspot)', 'var(--discovery)', 'var(--cyan)', 'var(--mastery)'][Math.max(0, strength - 1)]

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await signUp(name, email, password)
      /* A new account meets MT first, then takes the class detection exam. */
      navigate('/onboarding')
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="auth">
      <section className="auth-visual">
        <NeuralBackground density={1.15} opacity={0.7} />
        <span className="orb-glow" style={{ width: 360, height: 360, top: -70, right: -40, background: 'rgba(147,51,234,.14)' }} />
        <span className="orb-glow" style={{ width: 300, height: 300, bottom: 60, left: -40, background: 'rgba(34,197,94,.1)', animationDelay: '-8s' }} />

        <div className="auth-visual-inner row-between">
          <Logo />
          <span className="tag" style={{ color: 'var(--lime)' }}>
            <Icon name="ShieldCheck" size={11} /> Private by design
          </span>
        </div>

        <div className="auth-hero">
          <h1>
            Start with four questions.
            <br />
            <span className="grad-text">Leave with a class.</span>
          </h1>
          <p>
            Two short quizzes reveal whether you are strong, unsure, confidently wrong, or still exploring — and a
            course is built for that exact place.
          </p>
          <div className="auth-stats">
            <div><div className="v" style={{ color: 'var(--cyan)' }}>2</div><div className="l">Probe quizzes</div></div>
            <div><div className="v" style={{ color: 'var(--magenta)' }}>4</div><div className="l">Morph engines</div></div>
            <div><div className="v" style={{ color: 'var(--lime)' }}>1</div><div className="l">Personal course</div></div>
          </div>
        </div>

        <div style={{ position: 'absolute', right: 30, bottom: 20, opacity: 0.5, width: 210, height: 210 }}>
          <ClassEmblem classKey="mastery" size={210} />
        </div>
      </section>

      <section className="auth-panel">
        <motion.div className="auth-card glass" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }} key={step}>
                      <>
              <div className="eyebrow" style={{ marginBottom: 10 }}>Create account</div>
              <h2>Enter the <span className="grad-text">lab</span></h2>
              <p className="sub">Free while you are learning. No card needed.</p>

              <form onSubmit={submit} className="col gap-16">
                <div className="field">
                  <label htmlFor="name">Full name</label>
                  <div className="input-wrap">
                    <span className="lead"><Icon name="User" /></span>
                    <input id="name" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" autoComplete="name" required />
                  </div>
                </div>

                <div className="field">
                  <label htmlFor="email">Email address</label>
                  <div className="input-wrap">
                    <span className="lead"><Icon name="Mail" /></span>
                    <input id="email" className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" autoComplete="email" required />
                  </div>
                </div>

                <div className="field">
                  <label htmlFor="password">Password</label>
                  <div className="input-wrap">
                    <span className="lead"><Icon name="Lock" /></span>
                    <input id="password" className="input" type={show ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 8 characters" autoComplete="new-password" required minLength={8} />
                    <button type="button" className="trail" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide password' : 'Show password'}>
                      <Icon name={show ? 'EyeOff' : 'Eye'} />
                    </button>
                  </div>
                  <div className="strength" aria-hidden="true">
                    {[0, 1, 2, 3].map((i) => (
                      <i key={i} style={{ background: i < strength ? strengthColor : 'var(--surface-3)' }} />
                    ))}
                  </div>
                  <span className="tiny dim">{strength >= 3 ? 'Strong password' : strength >= 1 ? 'Add length, capitals, numbers' : 'Use 8 or more characters'}</span>
                </div>

                <label className="row" style={{ gap: 9, cursor: 'pointer', fontSize: 12.5, color: 'var(--text-2)', alignItems: 'flex-start' }}>
                  <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} style={{ accentColor: '#4f46e5', marginTop: 3, width: 15, height: 15 }} required />
                  <span>I agree to the Terms and the Privacy Policy of METACOGNITIVE AI TUTOR.</span>
                </label>

                {error && (
                  <div className="callout danger" style={{ padding: '10px 13px', fontSize: 12 }}>
                    {error}
                  </div>
                )}

                <button className="btn btn-primary btn-lg btn-block" type="submit" disabled={!agree || busy}>
                  <Icon name="Sparkles" size={16} /> {busy ? 'Creating your account…' : 'Create account'}
                </button>
              </form>

              <div className="auth-foot">
                Already here? <Link to="/">Sign in</Link>
              </div>
            </>

        </motion.div>
      </section>
    </div>
  )
}
