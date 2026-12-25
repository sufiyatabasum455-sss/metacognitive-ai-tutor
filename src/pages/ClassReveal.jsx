import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import ClassEmblem from '../components/ClassEmblem'
import NeuralBackground from '../components/NeuralBackground'
import { Logo, ProgressBar } from '../components/UI'
import Icon from '../lib/Icon'
import { classes } from '../data/mock'

const order = ['mastery', 'impostor', 'blindspot', 'discovery']

export default function ClassReveal() {
  const navigate = useNavigate()
  const location = useLocation()
  const initial = location.state?.classKey || 'impostor'
  const counts = location.state?.zones
  const [key, setKey] = useState(initial)
  const [revealed, setRevealed] = useState(false)
  const c = classes[key]

  useEffect(() => {
    const id = setTimeout(() => setRevealed(true), 900)
    return () => clearTimeout(id)
  }, [])

  useEffect(() => {
    setRevealed(false)
    const id = setTimeout(() => setRevealed(true), 500)
    return () => clearTimeout(id)
  }, [key])

  const path = {
    mastery: ['Compression power sheets', 'Skip-gate micro checks', 'Edge cases & internals', 'Challenge-first ordering', 'Teach-back to MT'],
    impostor: ['Your evidence mirror', 'Predict → verify loops', 'Calibration meter', 'Scaffold fading', 'Speed rounds'],
    blindspot: ['Misconception detection', 'Refutation texts', 'Contrasting cases', 'Spot-the-trap drills', '1-3-7 day re-tests'],
    discovery: ['Prerequisite walk', 'Micro-chunked lessons', 'Analogy-first openings', 'Worked → faded examples', '80% mastery gates'],
  }[key]

  return (
    <div className="reveal-page" style={{ background: `radial-gradient(1100px 700px at 50% 0%, ${c.color}18, transparent 65%)` }}>
      <NeuralBackground density={1.2} opacity={0.55} />
      <span className="orb-glow" style={{ width: 460, height: 460, top: '4%', left: '50%', transform: 'translateX(-50%)', background: `${c.color}22` }} />

      <div style={{ position: 'absolute', top: 22, left: 26, right: 26, display: 'flex', justifyContent: 'space-between', alignItems: 'center', zIndex: 5 }}>
        <Logo />
        <button className="btn btn-ghost btn-sm" onClick={() => navigate('/dashboard')}><Icon name="X" size={14} /> Skip</button>
      </div>

      <div className="reveal-inner">
        <motion.div className="eyebrow" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }} style={{ letterSpacing: '.3em' }}>
          Detection + confirmation complete
        </motion.div>

        <motion.div
          className="reveal-emblem"
          initial={{ opacity: 0, scale: 0.55, rotate: -25 }}
          animate={{ opacity: 1, scale: 1, rotate: 0 }}
          transition={{ duration: 1.1, ease: [0.22, 1, 0.36, 1] }}
        >
          <AnimatePresence mode="wait">
            <motion.div key={key} initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }} transition={{ duration: 0.45 }}>
              <ClassEmblem classKey={key} size={360} />
            </motion.div>
          </AnimatePresence>
        </motion.div>

        <AnimatePresence mode="wait">
          <motion.div key={key} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: revealed ? 0 : 0.4 }}>
            <div className="eyebrow" style={{ color: c.color, marginBottom: 6 }}>Your learning class</div>
            <h1 className="reveal-title" style={{ color: c.color }}>
              {c.name}
            </h1>
            <p style={{ color: 'var(--text)', fontSize: 17, fontWeight: 500, marginBottom: 8, fontFamily: 'var(--font-display)' }}>{c.tagline}</p>
            <p className="reveal-sub">{c.description}</p>

            <div className="reveal-stats">
              {[
                { v: `${c.stats.accuracy}%`, l: 'Accuracy' },
                { v: `${c.stats.confidence}%`, l: 'Confidence' },
                { v: c.stats.time, l: 'Time / expected' },
                { v: `${c.stats.streak}`, l: 'Day streak' },
              ].map((s, i) => (
                <motion.div key={s.l} className="stat" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.5 + i * 0.08 }}>
                  <div className="v" style={{ color: c.color }}>{s.v}</div>
                  <div className="l">{s.l}</div>
                </motion.div>
              ))}
            </div>

            <div className="reveal-zones">
              {[
                ['Mastery', counts?.mastery ?? 6, '#7c5cfc'],
                ['Impostor', counts?.impostor ?? 11, '#3b82f6'],
                ['Blind Spot', counts?.blindspot ?? 3, '#f97316'],
                ['Discovery', counts?.discovery ?? 4, '#22c55e'],
              ].map(([label, n, color]) => (
                <div className="zone-cell" key={label}>
                  <div className="n" style={{ color }}>{n}</div>
                  <div className="l">{label}</div>
                </div>
              ))}
            </div>

            <div className="glass card" style={{ maxWidth: 700, margin: '0 auto 26px', textAlign: 'left' }}>
              <div className="row-between" style={{ marginBottom: 14 }}>
                <div className="row gap-10">
                  <span className="learn-approach" style={{ '--zone': c.color }}>
                    <Icon name="Route" size={12} /> {c.approach}
                  </span>
                  <span className="tiny dim">{c.approachTag}</span>
                </div>
                <span className="tiny dim">5 stages</span>
              </div>
              <div className="col gap-8">
                {path.map((p, i) => (
                  <div key={p} className="row gap-10">
                    <span style={{ width: 20, height: 20, borderRadius: 7, display: 'grid', placeItems: 'center', fontSize: 10, fontFamily: 'var(--font-display)', fontWeight: 600, background: `${c.color}18`, color: c.color, border: `1px solid ${c.color}44` }}>
                      {i + 1}
                    </span>
                    <span className="small" style={{ color: 'var(--text-2)' }}>{p}</span>
                  </div>
                ))}
              </div>
              <div style={{ marginTop: 14 }}>
                <div className="row-between tiny dim" style={{ marginBottom: 6 }}>
                  <span>Path readiness</span>
                  <span style={{ color: c.color }}>18%</span>
                </div>
                <ProgressBar value={18} className="thin" />
              </div>
            </div>
          </motion.div>
        </AnimatePresence>

        <div className="row gap-10" style={{ justifyContent: 'center', flexWrap: 'wrap', marginBottom: 20 }}>
          <button className="btn btn-primary btn-lg" onClick={() => navigate('/learn/python')}>
            <Icon name="Play" size={16} /> Start my {c.approach} path
          </button>
          <button className="btn btn-lg btn-outline" onClick={() => navigate('/analysis')}>
            <Icon name="ChartLine" size={16} /> See the full breakdown
          </button>
        </div>

        <div className="row gap-8" style={{ justifyContent: 'center', flexWrap: 'wrap' }}>
          <span className="tiny dim">Preview other classes:</span>
          {order.map((k) => (
            <button
              key={k}
              className="chip"
              onClick={() => setKey(k)}
              style={k === key ? { color: classes[k].color, borderColor: classes[k].color, background: `${classes[k].color}14` } : undefined}
            >
              <span style={{ width: 6, height: 6, borderRadius: 9, background: classes[k].color }} />
              {classes[k].name}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
