import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import Icon from '../lib/Icon'

/* Badge and level-up toasts. Any page can call celebrate() to raise one. */
export default function RewardToast() {
  const [items, setItems] = useState([])

  useEffect(() => {
    const onCelebrate = (event) => {
      const { badges = [], level = 0, xp } = event.detail || {}
      const stamp = Date.now()
      const next = badges.map((b, i) => ({
        key: `${stamp}-${b.id}-${i}`,
        kind: 'badge',
        title: b.name,
        desc: b.desc,
        color: b.color || '#f59e0b',
        tier: b.tierLabel || b.tier || '',
        icon: b.icon || 'Medal',
        xp: b.xp,
      }))
      if (level) {
        next.push({ key: `${stamp}-lvl`, kind: 'level', title: `Level ${level}`, desc: 'Your XP crossed a new level.', color: '#4f46e5', icon: 'TrendingUp', xp: null })
      }
      if (xp && !next.length) return
      if (!next.length) return
      setItems((list) => [...list, ...next].slice(-4))
      next.forEach((item) => {
        setTimeout(() => setItems((list) => list.filter((x) => x.key !== item.key)), 5200)
      })
    }
    window.addEventListener('mt:celebrate', onCelebrate)
    return () => window.removeEventListener('mt:celebrate', onCelebrate)
  }, [])

  return (
    <div className="reward-stack" aria-live="polite">
      <AnimatePresence>
        {items.map((item) => (
          <motion.div
            key={item.key}
            className={`reward-toast ${item.kind}`}
            style={{ '--rc': item.color }}
            initial={{ opacity: 0, y: 26, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, x: 40, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 320, damping: 26 }}
            onClick={() => setItems((list) => list.filter((x) => x.key !== item.key))}
            role="status"
          >
            <div className="burst" aria-hidden="true">
              {Array.from({ length: 10 }).map((_, i) => (
                <i key={i} style={{ '--i': i }} />
              ))}
            </div>
            <div className="ico">
              <Icon name={item.icon} size={20} />
            </div>
            <div className="grow" style={{ minWidth: 0 }}>
              <div className="eyebrow" style={{ color: item.color }}>
                {item.kind === 'level' ? 'Level up' : `Badge unlocked${item.tier ? ` · ${item.tier}` : ''}`}
              </div>
              <div className="t">{item.title}</div>
              <div className="tiny dim">{item.desc}</div>
            </div>
            {item.xp ? <span className="xp">+{item.xp} XP</span> : null}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  )
}
