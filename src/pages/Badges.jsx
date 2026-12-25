import { useEffect, useState } from 'react'
import { ProgressBar, SectionTitle } from '../components/UI'
import Icon from '../lib/Icon'
import { api } from '../lib/api'

const tierColor = { bronze: '#c2824a', silver: '#94a3b8', gold: '#eab308', legend: '#8b5cf6' }

function BadgeCard({ b }) {
  return (
    <div className={`badge-card glass ${b.earned ? '' : 'locked'}`} style={{ '--bc': b.color }}>
      <div className="medal">
        <span className="hex" />
        <Icon name={b.earned ? b.icon : 'Lock'} size={26} />
      </div>
      <div className="row" style={{ justifyContent: 'center', marginBottom: 6 }}>
        <span className="tag" style={{ color: tierColor[b.tier] || b.color, borderColor: `${tierColor[b.tier] || b.color}55`, background: 'transparent' }}>
          {b.tierLabel || b.tier}
        </span>
      </div>
      <h4>{b.name}</h4>
      <p className="desc">{b.desc}</p>
      {b.earned ? (
        <div className="row-between" style={{ marginTop: 10 }}>
          <span className="tiny" style={{ color: b.color }}>+{b.xp} XP</span>
          <span className="tiny dim">
            {b.earnedAt ? new Date(b.earnedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : 'Earned'}
          </span>
        </div>
      ) : (
        <div style={{ marginTop: 10 }}>
          <ProgressBar value={b.progress || 0} className="thin" />
          <div className="row-between tiny dim" style={{ marginTop: 5 }}>
            <span>{b.progress || 0}% there</span>
            <span>+{b.xp} XP</span>
          </div>
        </div>
      )}
    </div>
  )
}

export default function Badges() {
  const [tab, setTab] = useState('overall')
  const [data, setData] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    api('/me/gamification')
      .then(setData)
      .catch((err) => setError(err.message))
  }, [])

  const overall = data?.overall || []
  const course = data?.course || []
  const list = tab === 'overall' ? overall : course
  const earned = list.filter((b) => b.earned).length
  const user = data?.user
  const xp = user?.xp ?? 0
  const level = user?.level ?? 1
  const xpPct = Math.min(100, Math.round(((xp % 600) / 600) * 100))
  const next = [...overall, ...course].find((b) => !b.earned)

  if (error) return <div className="page"><div className="callout danger">{error}</div></div>

  if (!data) {
    return (
      <div className="page center" style={{ minHeight: '50vh' }}>
        <span className="spinner" aria-label="Loading badges" />
      </div>
    )
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <span className="eyebrow">Gamification</span>
          <h1>Badges & <span className="grad-text">collections</span></h1>
          <p>Marks of real progress on this account. Locked badges stay grey until you earn them.</p>
        </div>
        <div className="glass row gap-16" style={{ padding: '10px 18px', borderRadius: 14 }}>
          <div>
            <div className="eyebrow">Collected</div>
            <div style={{ fontFamily: 'var(--font-display)', fontSize: 20, fontWeight: 600 }}>
              {data.earned}
              <span className="dim" style={{ fontSize: 13 }}>/{data.total}</span>
            </div>
          </div>
          <div style={{ width: 1, height: 32, background: 'var(--line)' }} />
          <div>
            <div className="eyebrow">Next unlock</div>
            <div style={{ fontSize: 12.5, color: 'var(--lime)' }}>{next ? `${next.name} · ${next.progress}%` : 'All earned'}</div>
          </div>
        </div>
      </div>

      <div className="glass" style={{ padding: 22, marginBottom: 20, background: 'linear-gradient(120deg, rgba(79,70,229,.07), rgba(139,92,246,.06))' }}>
        <div className="row gap-16 wrap">
          <div style={{ width: 60, height: 60, borderRadius: 18, display: 'grid', placeItems: 'center', background: 'var(--surface-2)', border: '1px solid var(--line-strong)', color: 'var(--cyan)' }}>
            <Icon name="Trophy" size={28} />
          </div>
          <div className="grow" style={{ minWidth: 220 }}>
            <div className="strong">Level {level}</div>
            <div className="tiny dim" style={{ marginBottom: 8 }}>{xp} XP · {100 - xpPct}% of this level still to go</div>
            <ProgressBar value={xpPct} />
          </div>
          <div className="row gap-10">
            {['Spark', 'Coder', 'Architect', 'Sage', 'Legend'].map((t, i) => (
              <span key={t} className="tiny" style={{ color: i < Math.min(5, Math.ceil(level / 3)) ? 'var(--cyan)' : 'var(--text-3)', fontWeight: i === Math.min(4, Math.ceil(level / 3) - 1) ? 600 : 400 }}>
                {t}
              </span>
            ))}
          </div>
        </div>
      </div>

      <div className="grid g4" style={{ marginBottom: 20 }}>
        {(data.tiers || []).map((t) => (
          <div key={t.key} className="glass card" style={{ padding: 14 }}>
            <div className="row-between" style={{ marginBottom: 8 }}>
              <span className="tiny" style={{ color: tierColor[t.key], textTransform: 'uppercase', letterSpacing: '.1em', fontWeight: 600 }}>{t.key}</span>
              <span className="tiny dim">{t.earned}/{t.total}</span>
            </div>
            <ProgressBar value={t.total ? (t.earned / t.total) * 100 : 0} className="thin" />
          </div>
        ))}
      </div>

      {data.recent?.length > 0 && (
        <>
          <SectionTitle title="Recently unlocked" action={<span className="tiny dim">Newest first</span>} />
          <div className="grid g4" style={{ marginBottom: 26 }}>
            {data.recent.slice(0, 4).map((b) => (
              <div key={b.id} className="glass card" style={{ padding: 14, borderColor: `${b.color}44` }}>
                <div className="row gap-10">
                  <span style={{ width: 34, height: 34, borderRadius: 10, display: 'grid', placeItems: 'center', background: `${b.color}18`, color: b.color, flex: 'none' }}>
                    <Icon name={b.icon} size={16} />
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 12.5, fontWeight: 600 }}>{b.name}</div>
                    <div className="tiny dim">{b.tierLabel} · +{b.xp} XP</div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      <div className="row-between wrap gap-12" style={{ marginBottom: 18 }}>
        <div className="tabs">
          <button className={tab === 'overall' ? 'active' : ''} onClick={() => setTab('overall')}>Overall badges</button>
          <button className={tab === 'course' ? 'active' : ''} onClick={() => setTab('course')}>Course badges</button>
        </div>
        <span className="tiny dim">{earned} of {list.length} earned in this set</span>
      </div>

      <div className="grid g4">
        {list.map((b) => (
          <BadgeCard key={b.id} b={b} />
        ))}
      </div>

      <SectionTitle title="How badges work" style={{ marginTop: 28 }} />
      <div className="grid g3">
        {[
          { icon: 'Sparkles', t: 'Earned automatically', d: 'Badges unlock the moment the criteria is met. No claim step.' },
          { icon: 'Flame', t: 'Streaks count for you', d: 'A day with any answer, quiz or event keeps your streak alive.' },
          { icon: 'Crown', t: 'Per account and per course', d: 'Each account keeps its own badges, and each course has its own four badges.' },
        ].map((x) => (
          <div key={x.t} className="glass card">
            <Icon name={x.icon} size={20} style={{ color: 'var(--cyan)', marginBottom: 10 }} />
            <div className="strong" style={{ fontSize: 13, marginBottom: 4 }}>{x.t}</div>
            <p className="tiny" style={{ color: 'var(--text-3)', lineHeight: 1.6 }}>{x.d}</p>
          </div>
        ))}
      </div>
    </div>
  )
}
