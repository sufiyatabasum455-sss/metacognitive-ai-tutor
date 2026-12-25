import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Icon from '../lib/Icon'

/* 3D-inspired orbit carousel: items ride an elliptical ring in front of the camera. */
export default function OrbitCarousel({ items = [] }) {
  const [t, setT] = useState(0)
  const navigate = useNavigate()
  const reduced = typeof document !== 'undefined' && document.documentElement.dataset.motion === 'reduced'

  useEffect(() => {
    if (reduced) return
    const id = setInterval(() => setT((v) => v + 0.0035), 40)
    return () => clearInterval(id)
  }, [reduced])

  const rx = 250
  const ry = 95

  return (
    <div className="orbit-stage glass" style={{ perspective: 900 }}>
      <div style={{ position: 'absolute', inset: 0, background: 'radial-gradient(500px 240px at 50% 50%, rgba(79,70,229,.08), transparent 70%)' }} />
      <div style={{ position: 'relative', width: '100%', height: '100%' }}>
        <div style={{ position: 'absolute', left: '50%', top: '50%', width: 0, height: 0 }}>
          <div
            style={{
              position: 'absolute',
              left: -rx,
              top: -ry,
              width: rx * 2,
              height: ry * 2,
              border: '1px dashed rgba(79,70,229,.22)',
              borderRadius: '50%',
              transform: 'rotateX(58deg)',
            }}
          />
          <div
            style={{
              position: 'absolute',
              left: -rx * 0.6,
              top: -ry * 0.6,
              width: rx * 1.2,
              height: ry * 1.2,
              border: '1px solid rgba(147,51,234,.16)',
              borderRadius: '50%',
              transform: 'rotateX(58deg)',
            }}
          />
          <div style={{ position: 'absolute', width: 120, height: 120, left: -60, top: -60, borderRadius: '50%', background: 'radial-gradient(circle, rgba(79,70,229,.14), transparent 68%)', filter: 'blur(8px)' }} />

          {items.map((c, i) => {
            const angle = (i / items.length) * Math.PI * 2 + t
            const x = Math.cos(angle) * rx
            const y = Math.sin(angle) * ry
            const depth = (Math.sin(angle) + 1) / 2
            const scale = 0.74 + depth * 0.34
            const dim = angle % (Math.PI * 2)
            return (
              <button
                key={c.id}
                className="orbit-item"
                onClick={() => navigate(`/catalog/${c.id}`)}
                style={{
                  '--acc': c.accent,
                  transform: `translate3d(${x}px, ${y}px, 0) scale(${scale})`,
                  zIndex: Math.round(depth * 100),
                  opacity: 0.42 + depth * 0.58,
                  filter: depth < 0.35 ? 'blur(.4px)' : 'none',
                  left: 0,
                  top: 0,
                  margin: '-39px 0 0 -61px',
                }}
                aria-label={`Explore ${c.title}`}
              >
                <div className="row-between">
                  <Icon name={c.icon} size={15} />
                  <span className="tiny" style={{ color: 'var(--text-3)' }}>{c.modules}m</span>
                </div>
                <div className="t">{c.title}</div>
              </button>
            )
          })}
        </div>
      </div>
      <div style={{ position: 'absolute', bottom: 14, left: 0, right: 0, textAlign: 'center' }} className="tiny dim">
        <Icon name="Orbit" size={12} style={{ display: 'inline', verticalAlign: -2, marginRight: 5 }} />
        Featured orbit · click a node to open the course
      </div>
    </div>
  )
}
