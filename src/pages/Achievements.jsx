import { useEffect, useState } from 'react'
import { ProgressBar, SectionTitle, Stat } from '../components/UI'
import Icon from '../lib/Icon'
import { api } from '../lib/api'

export default function Achievements() {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    api('/me/gamification')
      .then(setData)
      .catch((err) => setError(err.message))
  }, [])

  if (error) return <div className="page"><div className="callout danger">{error}</div></div>

  if (!data) {
    return (
      <div className="page center" style={{ minHeight: '50vh' }}>
        <span className="spinner" aria-label="Loading achievements" />
      </div>
    )
  }

  const stats = data.stats
  const timeline = data.timeline || []
  const next = [...data.overall, ...data.course].filter((b) => !b.earned).sort((a, b) => b.progress - a.progress).slice(0, 3)
  const bestCase = data.user?.classKey || 'discovery'

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <span className="eyebrow">Milestones</span>
          <h1>Your <span className="grad-text">achievements</span></h1>
          <p>Records, class changes and the road to the next milestone, for this account only.</p>
        </div>
      </div>

      <div className="grid g4" style={{ marginBottom: 22 }}>
        <Stat label="Badges" value={String(data.earned)} icon="Medal" sub={`of ${data.total} total`} />
        <Stat label="Best quiz" value={`${stats.total ? stats.accuracy : 0}%`} icon="Star" tone="var(--lime)" sub={`${stats.total} answers graded`} />
        <Stat label="Streak" value={`${data.streak} days`} icon="Flame" tone="var(--discovery)" sub="Current run" />
        <Stat label="Class" value={bestCase} icon="TrendingUp" tone="var(--magenta)" sub="From your answer zones" />
      </div>

      <div className="grid" style={{ gridTemplateColumns: '1.4fr 1fr', gap: 18 }}>
        <div className="glass card">
          <SectionTitle title="Timeline" action={<span className="tiny dim">Most recent first</span>} style={{ marginBottom: 18 }} />
          {timeline.length ? (
            <div className="timeline">
              {timeline.map((t) => (
                <div className="tl-item" key={t.id}>
                  <div className="row gap-10" style={{ alignItems: 'flex-start' }}>
                    <span style={{ width: 30, height: 30, borderRadius: 9, display: 'grid', placeItems: 'center', background: `${t.color}18`, color: t.color, flex: 'none', marginTop: -2 }}>
                      <Icon name={t.icon} size={14} />
                    </span>
                    <div className="grow">
                      <div className="row-between">
                        <span style={{ fontSize: 13, fontWeight: 600 }}>{t.title}</span>
                        <span className="tiny dim">{t.date}</span>
                      </div>
                      <p className="tiny" style={{ color: 'var(--text-3)', marginTop: 3, lineHeight: 1.55 }}>{t.body}</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="small dim">No milestones yet. Finish a lesson or a quiz and it will appear here.</div>
          )}
        </div>

        <div className="col gap-16">
          <div className="glass card">
            <SectionTitle title="Streak" action={<span className="tag" style={{ color: 'var(--discovery)' }}>{data.streak} days</span>} style={{ marginBottom: 14 }} />
            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 14 }}>
              {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => {
                const live = i < Math.min(7, data.streak)
                return (
                  <div key={i} className="center">
                    <div style={{ width: 34, height: 34, borderRadius: 10, display: 'grid', placeItems: 'center', background: live ? 'rgba(255,138,61,.16)' : 'var(--surface)', border: `1px solid ${live ? 'rgba(255,138,61,.4)' : 'var(--line)'}`, color: live ? 'var(--discovery)' : 'var(--text-3)' }}>
                      <Icon name={live ? 'Flame' : 'Circle'} size={15} />
                    </div>
                    <div className="tiny dim" style={{ marginTop: 4 }}>{d}</div>
                  </div>
                )
              })}
            </div>
            <div className="row-between">
              <div>
                <div className="strong" style={{ fontSize: 12.5 }}>Next streak badge</div>
                <div className="tiny dim">{data.streak >= 30 ? 'Unstoppable is earned.' : `${30 - data.streak} more days for Unstoppable`}</div>
              </div>
              <Icon name="Snowflake" size={20} style={{ color: 'var(--cyan)' }} />
            </div>
          </div>

          <div className="glass card">
            <SectionTitle title="Recently unlocked" action={<span className="tiny dim">{data.recent?.length || 0} new</span>} style={{ marginBottom: 14 }} />
            {data.recent?.length ? (
              <div className="col gap-10">
                {data.recent.slice(0, 5).map((b) => (
                  <div key={b.id} className="row gap-10" style={{ alignItems: 'center' }}>
                    <span style={{ width: 32, height: 32, borderRadius: 10, display: 'grid', placeItems: 'center', background: `${b.color}18`, color: b.color, flex: 'none' }}>
                      <Icon name={b.icon} size={15} />
                    </span>
                    <div className="grow" style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 12.5, fontWeight: 500 }}>{b.name}</div>
                      <div className="tiny dim">{b.tierLabel} · +{b.xp} XP</div>
                    </div>
                    <span className="tiny dim nowrap">
                      {b.earnedAt ? new Date(b.earnedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : ''}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="small dim">No badge unlocked yet. Answer a question to earn First Spark.</div>
            )}
          </div>

          <div className="glass card">
            <SectionTitle title="Closest badges" style={{ marginBottom: 14 }} />
            {next.length ? (
              <div className="col gap-16">
                {next.map((n) => (
                  <div key={n.id}>
                    <div className="row-between" style={{ marginBottom: 6 }}>
                      <span className="row gap-8 small"><Icon name={n.icon} size={14} style={{ color: n.color }} /> {n.name}</span>
                      <span className="tiny dim">{n.progress}%</span>
                    </div>
                    <ProgressBar value={n.progress} className="thin" />
                    <div className="tiny dim" style={{ marginTop: 4 }}>{n.desc}</div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="small dim">Every badge is earned. Well done.</div>
            )}
          </div>

          <div className="glass card" style={{ background: 'linear-gradient(130deg, rgba(34,197,94,.08), transparent)' }}>
            <div className="row gap-10">
              <Icon name="Target" size={20} style={{ color: 'var(--lime)' }} />
              <div>
                <div className="strong" style={{ fontSize: 12.5 }}>Weekly goal</div>
                <div className="tiny dim">{Math.min(5, stats.lessonsDone)} of 5 lessons finished</div>
              </div>
            </div>
            <ProgressBar value={Math.min(100, Math.round((stats.lessonsDone / 5) * 100))} className="thin lime" />
          </div>
        </div>
      </div>
    </div>
  )
}
