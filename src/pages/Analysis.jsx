import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Line, LineChart, PolarAngleAxis, PolarGrid,
  PolarRadiusAxis, Radar, RadarChart, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis,
} from 'recharts'
import { useEffect, useState } from 'react'
import { ClassPill, SectionTitle } from '../components/UI'
import Icon from '../lib/Icon'
import { api } from '../lib/api'
import { useAuth } from '../lib/useLocalState'

const tip = {
  contentStyle: {
    background: 'var(--bg-elev)',
    border: '1px solid var(--line-strong)',
    borderRadius: 12,
    fontSize: 12,
    color: 'var(--text)',
    boxShadow: '0 12px 30px -12px rgba(15,23,42,.18)',
  },
  labelStyle: { color: 'var(--text-2)', fontSize: 11 },
}

const heatColor = ['var(--surface-3)', 'rgba(79,70,229,.18)', 'rgba(79,70,229,.36)', 'rgba(79,70,229,.6)', 'rgba(79,70,229,.9)']

const Empty = ({ text }) => (
  <div className="center" style={{ height: 200, color: 'var(--text-3)', fontSize: 12.5, textAlign: 'center', padding: 16 }}>
    {text}
  </div>
)

export default function Analysis() {
  const { user } = useAuth()
  const [live, setLive] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    api('/me/analysis')
      .then(setLive)
      .catch(() => setLive(null))
      .finally(() => setLoading(false))
  }, [])

  const stats = live?.stats || { accuracy: 0, confidence: 0, calibration: 0, total: 0, lessonsDone: 0, quizzes: 0, zones: {} }
  const days = live?.days || []
  const hasDays = days.length > 0
  const trendSub = !hasDays
    ? 'No study data yet'
    : days.length === 1
      ? 'Today only · your real data for today'
      : `${days.length} study days · real data only`
  const scatter = days.map((d) => ({ confidence: d.confidence, accuracy: d.score, day: d.label }))
  const topicRadar = (live?.byLesson || []).slice(0, 6).map((r) => ({
    topic: String(r.title || '').slice(0, 18),
    value: r.accuracy,
  }))
  const quizMix = live?.quizMix || []
  const responseTime = live?.responseTime || []
  const misconceptions = live?.misconceptions || []
  const heat = live?.heat || []
  const history = live?.history || []
  const rows = (live?.byLesson || []).map((r) => [
    r.title || r.lesson_id,
    r.accuracy,
    r.accuracy < 50 ? 'blindspot' : 'discovery',
    Math.max(0, Math.round(((r.confidence || 0) - (r.accuracy || 0)) / 25)),
    `${r.n} answers`,
  ])

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <span className="eyebrow">Learning analysis</span>
          <h1>Your <span className="grad-text">metacognitive map</span></h1>
          <p>Accuracy, confidence and speed from your own answers. Charts show only the days when you studied.</p>
        </div>
        <div className="row gap-8">
          <ClassPill classKey={user?.classKey || 'discovery'} />
        </div>
      </div>

      <div className="grid g4" style={{ marginBottom: 18 }}>
        <div className="glass card" style={{ padding: 16 }}>
          <div className="eyebrow" style={{ marginBottom: 8 }}>Accuracy</div>
          <div className="row" style={{ alignItems: 'flex-end', gap: 8 }}>
            <span style={{ fontFamily: 'var(--font-display)', fontSize: 30, fontWeight: 600 }}>{stats.accuracy}%</span>
            <span className="tiny dim" style={{ marginBottom: 6 }}>{stats.correct}/{stats.total} answers</span>
          </div>
        </div>
        <div className="glass card" style={{ padding: 16 }}>
          <div className="eyebrow" style={{ marginBottom: 8 }}>Calibration gap</div>
          <div className="row" style={{ alignItems: 'flex-end', gap: 8 }}>
            <span style={{ fontFamily: 'var(--font-display)', fontSize: 30, fontWeight: 600, color: 'var(--impostor)' }}>{stats.calibration}%</span>
            <span className="tiny dim" style={{ marginBottom: 6 }}>confidence {stats.confidence}%</span>
          </div>
        </div>
        <div className="glass card" style={{ padding: 16 }}>
          <div className="eyebrow" style={{ marginBottom: 8 }}>Misconceptions open</div>
          <div className="row" style={{ alignItems: 'flex-end', gap: 8 }}>
            <span style={{ fontFamily: 'var(--font-display)', fontSize: 30, fontWeight: 600, color: 'var(--blindspot)' }}>{stats.zones?.blindspot ?? 0}</span>
            <span className="tiny dim" style={{ marginBottom: 6 }}>confident + wrong answers</span>
          </div>
        </div>
        <div className="glass card" style={{ padding: 16 }}>
          <div className="eyebrow" style={{ marginBottom: 8 }}>Lessons finished</div>
          <div className="row" style={{ alignItems: 'flex-end', gap: 8 }}>
            <span style={{ fontFamily: 'var(--font-display)', fontSize: 30, fontWeight: 600 }}>{stats.lessonsDone}</span>
            <span className="tiny dim" style={{ marginBottom: 6 }}>of your courses</span>
          </div>
        </div>
      </div>

      <div className="grid" style={{ gridTemplateColumns: '1.6fr 1fr', gap: 18, marginBottom: 18 }}>
        <div className="chart-card glass">
          <div className="row-between">
            <div>
              <h3>Score and confidence trend</h3>
              <p className="sub">{trendSub}</p>
            </div>
            <div className="legend">
              <span><i style={{ background: '#4f46e5' }} />Score</span>
              <span><i style={{ background: '#3b82f6' }} />Confidence</span>
            </div>
          </div>
          {hasDays ? (
            <ResponsiveContainer width="100%" height={248}>
              <LineChart data={days} margin={{ left: -18, right: 12, top: 6 }}>
                <CartesianGrid stroke="var(--line)" vertical={false} />
                <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: 'var(--text-3)', fontSize: 11 }} />
                <YAxis tickLine={false} axisLine={false} tick={{ fill: 'var(--text-3)', fontSize: 11 }} domain={[0, 100]} />
                <Tooltip {...tip} />
                <Line type="monotone" dataKey="score" name="Score %" stroke="#4f46e5" strokeWidth={2.5} dot={{ r: 4, fill: '#4f46e5' }} activeDot={{ r: 6 }} />
                <Line type="monotone" dataKey="confidence" name="Confidence %" stroke="#3b82f6" strokeWidth={2.5} strokeDasharray="5 4" dot={{ r: 3.5, fill: '#3b82f6' }} />
              </LineChart>
            </ResponsiveContainer>
          ) : (
            <Empty text="No answers yet. Finish a lesson and your daily score appears here. Past weeks are never filled with fake data." />
          )}
        </div>

        <div className="chart-card glass">
          <h3>Topic mastery</h3>
          <p className="sub">Accuracy on each topic you studied</p>
          {topicRadar.length >= 3 ? (
            <ResponsiveContainer width="100%" height={248}>
              <RadarChart data={topicRadar} outerRadius="72%">
                <PolarGrid stroke="var(--line)" />
                <PolarAngleAxis dataKey="topic" tick={{ fill: 'var(--text-3)', fontSize: 10 }} />
                <PolarRadiusAxis angle={90} domain={[0, 100]} tick={false} axisLine={false} />
                <Radar dataKey="value" stroke="#4f46e5" fill="#4f46e5" fillOpacity={0.22} strokeWidth={2} />
                <Tooltip {...tip} />
              </RadarChart>
            </ResponsiveContainer>
          ) : (
            <Empty text={topicRadar.length ? 'Study at least three topics to see the mastery shape.' : 'No topic data yet.'} />
          )}
        </div>
      </div>

      <div className="grid" style={{ gridTemplateColumns: '1fr 1.4fr', gap: 18, marginBottom: 18 }}>
        <div className="chart-card glass">
          <h3>Confidence vs accuracy</h3>
          <p className="sub">One point per study day. Points near the diagonal are well calibrated</p>
          {scatter.length ? (
            <ResponsiveContainer width="100%" height={236}>
              <ScatterChart margin={{ left: -16, right: 8, top: 8 }}>
                <CartesianGrid stroke="var(--line)" />
                <XAxis type="number" dataKey="confidence" name="Confidence" domain={[0, 100]} tickLine={false} axisLine={false} tick={{ fill: 'var(--text-3)', fontSize: 11 }} />
                <YAxis type="number" dataKey="accuracy" name="Accuracy" domain={[0, 100]} tickLine={false} axisLine={false} tick={{ fill: 'var(--text-3)', fontSize: 11 }} />
                <ZAxis range={[90, 90]} />
                <Tooltip {...tip} />
                <Scatter data={scatter} fill="#8b5cf6" fillOpacity={0.75} />
              </ScatterChart>
            </ResponsiveContainer>
          ) : (
            <Empty text="No answers yet." />
          )}
          <div className="legend" style={{ marginTop: 6 }}>
            <span><i style={{ background: '#8b5cf6' }} />Study days</span>
            <span className="dim">High confidence with low accuracy = Blind Spot</span>
          </div>
        </div>

        <div className="chart-card glass">
          <div className="row-between">
            <div>
              <h3>Class distribution per quiz</h3>
              <p className="sub">{quizMix.length ? 'Zones from your real attempts' : 'No quiz attempts yet'}</p>
            </div>
          </div>
          {quizMix.length ? (
            <ResponsiveContainer width="100%" height={236}>
              <BarChart data={quizMix} margin={{ left: -20, right: 8, top: 8 }} barSize={26}>
                <CartesianGrid stroke="var(--line)" vertical={false} />
                <XAxis dataKey="quiz" tickLine={false} axisLine={false} tick={{ fill: 'var(--text-3)', fontSize: 11 }} />
                <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fill: 'var(--text-3)', fontSize: 11 }} />
                <Tooltip {...tip} />
                <Bar dataKey="mastery" name="Mastery" stackId="a" fill="#7c5cfc" />
                <Bar dataKey="impostor" name="Impostor" stackId="a" fill="#3b82f6" />
                <Bar dataKey="blindspot" name="Blind Spot" stackId="a" fill="#f97316" />
                <Bar dataKey="discovery" name="Discovery" stackId="a" fill="#22c55e" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <Empty text="Take a quiz or answer a lesson to see your zone mix." />
          )}
          <div className="legend" style={{ marginTop: 8 }}>
            <span><i style={{ background: '#7c5cfc' }} />Mastery</span>
            <span><i style={{ background: '#3b82f6' }} />Impostor</span>
            <span><i style={{ background: '#f97316' }} />Blind Spot</span>
            <span><i style={{ background: '#22c55e' }} />Discovery</span>
          </div>
        </div>
      </div>

      <div className="grid" style={{ gridTemplateColumns: '1.25fr 1fr', gap: 18, marginBottom: 18 }}>
        <div className="chart-card glass">
          <h3>Response time vs expected</h3>
          <p className="sub">Your average seconds per question difficulty</p>
          {responseTime.length ? (
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={responseTime} margin={{ left: -18, right: 8, top: 8 }} barSize={20}>
                <CartesianGrid stroke="var(--line)" vertical={false} />
                <XAxis dataKey="type" tickLine={false} axisLine={false} tick={{ fill: 'var(--text-3)', fontSize: 11 }} />
                <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fill: 'var(--text-3)', fontSize: 11 }} />
                <Tooltip {...tip} />
                <Bar dataKey="actual" name="Your seconds" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                <Bar dataKey="expected" name="Expected seconds" fill="var(--surface-3)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <Empty text="No timed answers yet." />
          )}
          <div className="legend" style={{ marginTop: 8 }}>
            <span><i style={{ background: '#4f46e5' }} />Your time</span>
            <span><i style={{ background: 'var(--surface-3)' }} />Expected</span>
          </div>
        </div>

        <div className="chart-card glass">
          <h3>Misconceptions over time</h3>
          <p className="sub">Resolved vs still open, per study day</p>
          {misconceptions.length ? (
            <ResponsiveContainer width="100%" height={220}>
              <AreaChart data={misconceptions} margin={{ left: -18, right: 8, top: 8 }}>
                <defs>
                  <linearGradient id="gResolved" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#7c5cfc" stopOpacity={0.4} />
                    <stop offset="100%" stopColor="#7c5cfc" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="var(--line)" vertical={false} />
                <XAxis dataKey="week" tickLine={false} axisLine={false} tick={{ fill: 'var(--text-3)', fontSize: 11 }} />
                <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fill: 'var(--text-3)', fontSize: 11 }} />
                <Tooltip {...tip} />
                <Area type="monotone" dataKey="resolved" name="Mastered answers" stroke="#7c5cfc" fill="url(#gResolved)" strokeWidth={2} />
                <Area type="monotone" dataKey="open" name="Open mistakes" stroke="#f97316" fill="transparent" strokeWidth={2} strokeDasharray="4 4" />
              </AreaChart>
            </ResponsiveContainer>
          ) : (
            <Empty text="No answers yet." />
          )}
        </div>
      </div>

      <div className="grid" style={{ gridTemplateColumns: '1.3fr 1fr', gap: 18 }}>
        <div className="chart-card glass">
          <div className="row-between" style={{ marginBottom: 14 }}>
            <div>
              <h3>Activity heatmap</h3>
              <p className="sub" style={{ marginBottom: 0 }}>Last 28 days · each cell is one real day, today is the last cell</p>
            </div>
            <div className="row gap-6 tiny dim">
              Low
              {heatColor.map((c, i) => <span key={i} style={{ width: 9, height: 9, borderRadius: 2, background: c }} />)}
              High
            </div>
          </div>
          <div className="heat-grid">
            {heat.map((h) => (
              <div
                key={h.day}
                className="heat-cell"
                style={{ background: heatColor[h.level || 0], outline: h.today ? '1px solid var(--cyan)' : undefined }}
                title={`${h.label}: ${h.n} answers`}
              />
            ))}
          </div>
          <div className="row" style={{ gap: 18, marginTop: 14, flexWrap: 'wrap' }}>
            <span className="row tiny" style={{ gap: 6, color: 'var(--text-2)' }}>
              <Icon name="CalendarCheck" size={13} style={{ color: 'var(--cyan)' }} /> Active days: {live?.activeDays ?? 0}
            </span>
            <span className="row tiny" style={{ gap: 6, color: 'var(--text-2)' }}>
              <Icon name="Flame" size={13} style={{ color: 'var(--discovery)' }} /> Longest streak: {live?.longestStreak ?? 0}d
            </span>
            <span className="row tiny" style={{ gap: 6, color: 'var(--text-2)' }}>
              <Icon name="Clock" size={13} style={{ color: 'var(--mastery)' }} /> Avg. answer: {live?.avgSeconds ?? 0}s
            </span>
          </div>
        </div>

        <div className="chart-card glass">
          <h3>Class history</h3>
          <p className="sub">Your submitted assessments</p>
          {history.length ? (
            <div className="timeline" style={{ marginTop: 14 }}>
              {history.map((h, i) => (
                <div className="tl-item" key={`${h.date}-${i}`}>
                  <div className="row-between" style={{ marginBottom: 3 }}>
                    <span style={{ fontFamily: 'var(--font-display)', fontSize: 13, fontWeight: 600, color: 'var(--cyan)' }}>{h.title}</span>
                    <span className="tiny dim">{new Date(h.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span>
                  </div>
                  <p className="tiny" style={{ color: 'var(--text-3)', lineHeight: 1.5 }}>{h.body}</p>
                </div>
              ))}
            </div>
          ) : (
            <Empty text="No assessments yet. Your quiz results will appear here." />
          )}
        </div>
      </div>

      <SectionTitle title="Personalised focus areas" style={{ marginTop: 26 }} action={<span className="tiny dim">Updated after each answer</span>} />
      <div className="glass card">
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5, minWidth: 620 }}>
            <thead>
              <tr style={{ color: 'var(--text-3)', textAlign: 'left', fontSize: 11, textTransform: 'uppercase', letterSpacing: '.08em' }}>
                {['Topic', 'Accuracy', 'Zone', 'Gap points', 'Answers', 'Action'].map((h) => (
                  <th key={h} style={{ padding: '8px 10px', borderBottom: '1px solid var(--line)', fontWeight: 500 }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(rows.length ? rows : [['No lesson answers yet', 0, 'discovery', 0, 'Start a lesson']]).map((r, i) => (
                <tr key={`${r[0]}-${i}`}>
                  <td style={{ padding: '11px 10px', borderBottom: '1px solid var(--line)' }}>{r[0]}</td>
                  <td style={{ padding: '11px 10px', borderBottom: '1px solid var(--line)', width: 150 }}>
                    <div className="row gap-8">
                      <div className="bar thin grow"><i style={{ width: `${Math.min(100, r[1] || 0)}%` }} /></div>
                      <span className="tiny">{r[1] || 0}%</span>
                    </div>
                  </td>
                  <td style={{ padding: '11px 10px', borderBottom: '1px solid var(--line)' }}>
                    <span style={{ color: r[2] === 'blindspot' ? 'var(--blindspot)' : 'var(--discovery)' }}>{r[2] === 'blindspot' ? 'Blind Spot' : 'Discovery'}</span>
                  </td>
                  <td style={{ padding: '11px 10px', borderBottom: '1px solid var(--line)', color: 'var(--text-3)' }}>{r[3]}</td>
                  <td style={{ padding: '11px 10px', borderBottom: '1px solid var(--line)', color: 'var(--text-3)' }}>{r[4]}</td>
                  <td style={{ padding: '11px 10px', borderBottom: '1px solid var(--line)' }}>
                    <a className="btn btn-sm btn-outline" href="/learn/python">Practise</a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      {loading && <p className="tiny dim center" style={{ marginTop: 12 }}>Loading your real progress…</p>}
    </div>
  )
}
