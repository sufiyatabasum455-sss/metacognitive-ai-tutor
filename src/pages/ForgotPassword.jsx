import { useState } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import NeuralBackground from '../components/NeuralBackground'
import { Logo } from '../components/UI'
import Icon from '../lib/Icon'

export default function ForgotPassword() {
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)

  return (
    <div className="auth">
      <section className="auth-visual">
        <NeuralBackground density={1} opacity={0.65} />
        <span className="orb-glow" style={{ width: 340, height: 340, top: -60, left: -50, background: 'rgba(79,70,229,.14)' }} />
        <div className="auth-visual-inner row-between">
          <Logo />
        </div>
        <div className="auth-hero">
          <h1>
            Reset your password.
            <br />
            <span className="grad-text">Keep your progress.</span>
          </h1>
          <p>Your class, XP, streak and course progress stay safe. Only the password changes.</p>
        </div>
      </section>

      <section className="auth-panel">
        <motion.div className="auth-card glass" initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45 }}>
          {!sent ? (
            <>
              <div className="eyebrow" style={{ marginBottom: 10 }}>Account recovery</div>
              <h2>Forgot password?</h2>
              <p className="sub" style={{ marginTop: 8 }}>
                Enter the email on your account. We send a secure link to set a new password.
              </p>
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  setSent(true)
                }}
                className="col gap-16"
              >
                <div className="field">
                  <label htmlFor="email">Email address</label>
                  <div className="input-wrap">
                    <span className="lead"><Icon name="Mail" /></span>
                    <input id="email" className="input" type="email" required placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
                  </div>
                </div>
                <button className="btn btn-primary btn-lg btn-block" type="submit">
                  <Icon name="Send" size={15} /> Send reset link
                </button>
              </form>
              <div className="auth-foot">
                <Link to="/"><Icon name="ArrowLeft" size={12} style={{ display: 'inline', verticalAlign: -1 }} /> Back to sign in</Link>
              </div>
            </>
          ) : (
            <div className="center">
              <div style={{ width: 78, height: 78, margin: '0 auto 18px', borderRadius: 24, display: 'grid', placeItems: 'center', background: 'rgba(34,197,94,.1)', border: '1px solid rgba(34,197,94,.35)', color: 'var(--lime)' }}>
                <Icon name="MailCheck" size={32} />
              </div>
              <h2 style={{ fontSize: 24 }}>Check your inbox</h2>
              <p className="sub" style={{ marginTop: 8 }}>
                A reset link went to <span style={{ color: 'var(--text)' }}>{email || 'your inbox'}</span>. It works once and expires in 30 minutes.
              </p>
              <div className="callout" style={{ marginTop: 20, textAlign: 'left' }}>
                No message after a few minutes? Check spam, or send it again.
              </div>
              <div className="row gap-8" style={{ marginTop: 20, justifyContent: 'center' }}>
                <button className="btn btn-outline btn-sm" onClick={() => setSent(false)}>Use another email</button>
                <Link to="/" className="btn btn-primary btn-sm">Back to sign in</Link>
              </div>
            </div>
          )}
        </motion.div>
      </section>
    </div>
  )
}
