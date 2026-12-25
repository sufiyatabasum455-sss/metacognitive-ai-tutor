import { classes } from '../data/mock'
import Icon from '../lib/Icon'
import { cx } from '../lib/utils'

export function Logo({ size = 40, compact = false, className = '' }) {
  return (
    <div className={cx('brand', className)} style={{ padding: 0 }}>
      <div className="brand-mark" style={{ width: size, height: size, borderRadius: size * 0.32 }}>
        <svg viewBox="0 0 64 64" aria-hidden="true">
          <defs>
            <linearGradient id="lg-brand" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#4F46E5" />
              <stop offset="1" stopColor="#8B5CF6" />
            </linearGradient>
          </defs>
          <path d="M32 7 L53 19.5 V44.5 L32 57 L11 44.5 V19.5 Z" fill="none" stroke="url(#lg-brand)" strokeWidth="2.6" />
          <circle cx="32" cy="32" r="5.4" fill="url(#lg-brand)" />
          <path d="M32 32 L21.5 21 M32 32 L42.5 21 M32 32 L21.5 43 M32 32 L42.5 43" stroke="#4F46E5" strokeWidth="1.3" opacity="0.75" />
        </svg>
      </div>
      {!compact && (
        <div className="brand-name">
          Metacognitive
          <span>AI Tutor</span>
        </div>
      )}
    </div>
  )
}

export function SectionTitle({ title, action, children, style }) {
  return (
    <div className="section-title" style={style}>
      <h2>{title}</h2>
      {action}
      {children}
    </div>
  )
}

export function ProgressBar({ value = 0, className = '' }) {
  return (
    <div className={cx('bar', className)} role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}>
      <i style={{ width: `${Math.min(100, value)}%` }} />
    </div>
  )
}

export function Stat({ label, value, icon, tone, sub }) {
  return (
    <div className="stat">
      <div className="v" style={tone ? { color: tone } : undefined}>
        {icon && <Icon name={icon} size={16} />}
        {value}
      </div>
      <div className="l">{label}</div>
      {sub && <div className="tiny dim" style={{ marginTop: 3 }}>{sub}</div>}
    </div>
  )
}

export function ClassPill({ classKey, size = 11.5 }) {
  const c = classes[classKey] || classes.impostor
  return (
    <span
      className="class-pill"
      style={{ color: c.color, background: `${c.color}16`, border: `1px solid ${c.color}44`, fontSize: size }}
    >
      <i /> {c.name}
    </span>
  )
}

export function Ring({ value = 0, size = 78, stroke = 6, color = 'var(--cyan)', label, sub }) {
  const r = (size - stroke) / 2
  const circ = 2 * Math.PI * r
  return (
    <div className="ring" style={{ width: size, height: size }}>
      <svg width={size} height={size}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--surface-3)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={circ - (circ * Math.min(100, value)) / 100}
          style={{ transition: 'stroke-dashoffset 1s cubic-bezier(.22,1,.36,1)' }}
        />
      </svg>
      <div className="ring-label">
        <div style={{ fontFamily: 'var(--font-display)', fontWeight: 600, fontSize: size * 0.22 }}>{label ?? `${value}%`}</div>
        {sub && <div className="tiny dim">{sub}</div>}
      </div>
    </div>
  )
}

export function Toggle({ on, onChange, label }) {
  return (
    <button
      type="button"
      className={cx('switch', on && 'on')}
      onClick={() => onChange(!on)}
      role="switch"
      aria-checked={on}
      aria-label={label}
    >
      <i />
    </button>
  )
}

export function Tooltip({ text, children }) {
  return (
    <span className="tooltip-host">
      {children}
      <span className="tooltip">{text}</span>
    </span>
  )
}

export function Empty({ icon = 'Sparkles', title, text, action }) {
  return (
    <div className="empty">
      <div className="ico">
        <Icon name={icon} size={24} />
      </div>
      <h3 style={{ fontSize: 16, marginBottom: 6 }}>{title}</h3>
      <p className="small" style={{ maxWidth: 380, margin: '0 auto 16px' }}>{text}</p>
      {action}
    </div>
  )
}

export function Skeleton({ h = 120, className = '', style }) {
  return <div className={cx('skeleton', className)} style={{ height: h, ...style }} />
}
