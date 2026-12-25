import { classes } from '../data/mock'

/* Holographic emblem for the four learning classes. Pure SVG + CSS. */
export default function ClassEmblem({ classKey = 'impostor', size = 240, animate = true, showRings = true }) {
  const key = classes[classKey] ? classKey : 'impostor'
  const c = classes[key]
  const color = c.color
  const id = `em-${key}`

  const glyphs = {
    mastery: (
      <>
        <path d="M50 66 L28 44 L36 36 L50 50 L64 36 L72 44 Z" fill={color} opacity="0.95" />
        <path d="M50 54 L34 38 L40 32 L50 42 L60 32 L66 38 Z" fill="#ffffff" opacity="0.7" />
        <circle cx="50" cy="70" r="3" fill={color} />
      </>
    ),
    impostor: (
      <>
        <path d="M50 32 L71 42 V59 C71 71 61 78 50 82 C39 78 29 71 29 59 V42 Z" fill="none" stroke={color} strokeWidth="2.5" />
        <path d="M40 56 Q50 48 60 56 Q50 64 40 56 Z" fill="none" stroke={color} strokeWidth="2" opacity="0.55" />
        <circle cx="50" cy="56" r="3.4" fill={color} />
        <path d="M32 80 L68 32" stroke={color} strokeWidth="1.4" opacity="0.35" />
        <circle cx="50" cy="24" r="2" fill={color} />
      </>
    ),
    blindspot: (
      <>
        <circle cx="50" cy="55" r="21" fill="none" stroke={color} strokeWidth="2.4" />
        <circle cx="50" cy="55" r="12.5" fill="none" stroke={color} strokeWidth="1.3" opacity="0.5" />
        <circle cx="50" cy="55" r="4" fill={color} />
        <path d="M50 29 V38 M50 72 V81 M24 55 H33 M67 55 H76" stroke={color} strokeWidth="2.4" strokeLinecap="round" />
        <path d="M29 84 L71 26" stroke={color} strokeWidth="1.6" opacity="0.5" strokeDasharray="3 4" />
      </>
    ),
    discovery: (
      <>
        <circle cx="50" cy="55" r="20" fill="none" stroke={color} strokeWidth="2.4" />
        <path d="M57 47 L53 59 L41 63 L45 51 Z" fill={color} />
        <circle cx="50" cy="55" r="2.6" fill="#ffffff" />
        <path d="M50 30 V24 M50 86 V80 M25 55 H31 M69 55 H75" stroke={color} strokeWidth="2" strokeLinecap="round" opacity="0.8" />
        <path d="M35 40 L31 36 M65 40 L69 36" stroke={color} strokeWidth="1.6" opacity="0.6" />
      </>
    ),
  }

  return (
    <svg viewBox="0 0 100 100" width={size} height={size} className="emblem-svg" style={{ '--zone': color }} role="img" aria-label={`${c.name} emblem`}>
      <defs>
        <radialGradient id={`${id}-glow`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={color} stopOpacity="0.28" />
          <stop offset="65%" stopColor={color} stopOpacity="0.06" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${id}-frame`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={color} />
          <stop offset="100%" stopColor="#94a3b8" stopOpacity="0.5" />
        </linearGradient>
      </defs>

      <circle cx="50" cy="55" r="49" fill={`url(#${id}-glow)`} />

      {showRings && (
        <>
          <g className={animate ? 'spin-slow' : ''} style={{ transformOrigin: '50px 55px' }}>
            <circle cx="50" cy="55" r="46" fill="none" stroke={color} strokeOpacity="0.3" strokeWidth="0.6" strokeDasharray="1 4" />
            <circle cx="50" cy="8" r="1.8" fill={color} />
            <circle cx="50" cy="102" r="1.2" fill={color} opacity="0.6" />
          </g>
          <g className={animate ? 'spin-rev' : ''} style={{ transformOrigin: '50px 55px' }}>
            <circle cx="50" cy="55" r="40" fill="none" stroke={color} strokeOpacity="0.22" strokeWidth="0.7" />
            <circle cx="90" cy="55" r="1.6" fill={color} opacity="0.9" />
          </g>
        </>
      )}

      <g className={animate ? 'emblem-pulse' : ''}>
        <path
          d="M50 18 L79 34.5 V67.5 L50 84 L21 67.5 V34.5 Z"
          fill={`url(#${id}-glow)`}
          stroke={`url(#${id}-frame)`}
          strokeWidth="1.1"
        />
        <path d="M50 24 L73.5 37.5 V64.5 L50 78 L26.5 64.5 V37.5 Z" fill="none" stroke={color} strokeOpacity="0.25" strokeWidth="0.6" />
        {glyphs[key]}
      </g>

      <g opacity="0.85">
        {[[22, 22], [80, 26], [16, 72], [86, 78], [50, 96], [12, 46], [90, 50]].map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r={i % 2 ? 0.9 : 1.3} fill={color} opacity={0.4 + (i % 3) * 0.2} />
        ))}
      </g>
    </svg>
  )
}
