import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import NeuralBackground from '../components/NeuralBackground'
import ClassEmblem from '../components/ClassEmblem'
import { Logo, ClassPill } from '../components/UI'
import Icon from '../lib/Icon'
import { useAuth } from '../lib/useLocalState'

export default function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [remember, setRemember] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const { signIn, signUp } = useAuth()
  const navigate = useNavigate()

  const submit = async (e) => {
    e.preventDefault()
    if (!email.includes('@') || password.length < 6) {
      setError('Enter a valid email and a password of 6 or more characters.')
      return
    }
    setBusy(true)
    setError('')
    try {
      await signIn(email, password)
      navigate('/dashboard')
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const demo = async () => {
    setBusy(true)
    setError('')
    try {
      await signIn('sufiya@metatutor.ai', 'metatutor')
      navigate('/dashboard')
    } catch {
      try {
        await signUp('Sufiya Tabasum', 'sufiya@metatutor.ai', 'metatutor')
        navigate('/dashboard')
      } catch (err) {
        setError(err.message)
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="auth">
      <section className="auth-visual">
        <NeuralBackground density={1.15} opacity={0.7} />
        <span className="orb-glow" style={{ width: 380, height: 380, top: -80, left: -60, background: 'rgba(79,70,229,.16)' }} />
        <span className="orb-glow" style={{ width: 320, height: 320, bottom: 40, right: 30, background: 'rgba(147,51,234,.12)', animationDelay: '-6s' }} />

        <div className="auth-visual-inner row-between">
          <Logo />
          <span className="tag" style={{ color: 'var(--cyan)' }}>
            <Icon name="Sparkles" size={11} /> Adaptive learning
          </span>
        </div>

        <div className="auth-hero">
          <div className="row" style={{ gap: 8, marginBottom: 16 }}>
            <ClassPill classKey="impostor" size={10} />
            <span className="tiny dim">Confidence-aware assessment</span>
          </div>
          <h1>
            Learn at the speed of <span className="grad-text">how sure you are.</span>
          </h1>
          <p>
            METACOGNITIVE AI TUTOR measures what you know, how fast you know it, and how sure you are.
            Then it rebuilds every lesson around the gap between those three.
          </p>
          <div className="auth-stats">
            <div>
              <div className="v grad-cyan">4</div>
              <div className="l">Learning classes</div>
            </div>
            <div>
              <div className="v" style={{ color: 'var(--magenta)' }}>50+</div>
              <div className="l">Seed courses</div>
            </div>
            <div>
              <div className="v" style={{ color: 'var(--lime)' }}>24/7</div>
              <div className="l">MT tutor</div>
            </div>
          </div>
        </div>

        <div style={{ position: 'absolute', right: 26, bottom: 18, opacity: 0.55, width: 220, height: 220 }}>
          <ClassEmblem classKey="impostor" size={220} />
        </div>
      </section>

      <section className="auth-panel">
        <motion.div
          className="auth-card glass"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
        >
          <div style={{ marginBottom: 22 }}>
            <div className="eyebrow" style={{ marginBottom: 10 }}>Welcome back</div>
            <h2>Sign in to your <span className="grad-text">learning lab</span></h2>
            <p className="sub" style={{ marginTop: 8, marginBottom: 0 }}>
              Your class, streak and progress are waiting.
            </p>
          </div>

          <form onSubmit={submit} className="col gap-16">
            <div className="field">
              <label htmlFor="email">Email address</label>
              <div className="input-wrap">
                <span className="lead"><Icon name="Mail" /></span>
                <input id="email" className="input" type="email" value={email} onChange={(e) => { setEmail(e.target.value); setError('') }} placeholder="you@example.com" autoComplete="email" required />
              </div>
            </div>

            <div className="field">
              <div className="row-between">
                <label htmlFor="password">Password</label>
                <Link to="/forgot" style={{ fontSize: 11.5, color: 'var(--cyan)' }}>Forgot password?</Link>
              </div>
              <div className="input-wrap">
                <span className="lead"><Icon name="Lock" /></span>
                <input id="password" className="input" type={show ? 'text' : 'password'} value={password} onChange={(e) => { setPassword(e.target.value); setError('') }} placeholder="••••••••" autoComplete="current-password" required />
                <button type="button" className="trail" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide password' : 'Show password'}>
                  <Icon name={show ? 'EyeOff' : 'Eye'} />
                </button>
              </div>
            </div>

            <label className="row" style={{ gap: 9, cursor: 'pointer', fontSize: 12.5, color: 'var(--text-2)' }}>
              <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} style={{ accentColor: '#4f46e5', width: 15, height: 15 }} />
              Remember me on this device
            </label>

            {error && (
              <div className="callout danger" style={{ padding: '10px 13px', fontSize: 12 }}>
                {error}
              </div>
            )}

            <button className="btn btn-primary btn-lg btn-block" type="submit" disabled={busy}>
              <Icon name="LogIn" size={16} /> {busy ? 'Signing in…' : 'Sign in'}
            </button>
          </form>

          <div className="auth-divider">OR LOOK AROUND</div>

          <button className="btn btn-outline btn-block" type="button" onClick={demo} disabled={busy}>
            <Icon name="UserRound" size={15} /> Open the sample account
          </button>
          <p className="tiny dim center" style={{ marginTop: 10 }}>
            The sample account is a separate demo. Your own progress never mixes with it.
          </p>

          <div className="auth-foot">
            New here? <Link to="/signup">Create an account</Link>
          </div>
        </motion.div>
      </section>
    </div>
  )
}
