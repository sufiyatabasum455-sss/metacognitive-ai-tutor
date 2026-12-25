import { useEffect, useState } from 'react'
import { Toggle } from '../components/UI'
import Icon from '../lib/Icon'
import { useAppearance, useAuth } from '../lib/useLocalState'
import { api } from '../lib/api'

const tabs = [
  { key: 'profile', label: 'Profile', icon: 'User' },
  { key: 'appearance', label: 'Appearance', icon: 'Palette' },
  { key: 'notifications', label: 'Notifications', icon: 'Bell' },
  { key: 'learning', label: 'Learning', icon: 'GraduationCap' },
  { key: 'accessibility', label: 'Accessibility', icon: 'Accessibility' },
  { key: 'security', label: 'Security', icon: 'Lock' },
]

export default function Settings() {
  const [tab, setTab] = useState('profile')
  const { theme, setTheme, motion, setMotion, lite, setLite } = useAppearance()
  const { user, updateUser } = useAuth()
  const [name, setName] = useState(user?.name || '')
  const [email, setEmail] = useState(user?.email || '')
  const [profileMsg, setProfileMsg] = useState('')
  const [pass, setPass] = useState({ current: '', next: '' })
  const [passMsg, setPassMsg] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    setName(user?.name || '')
    setEmail(user?.email || '')
  }, [user?.name, user?.email])

  const saveProfile = async () => {
    setBusy(true)
    setProfileMsg('')
    try {
      const res = await api('/me', { method: 'PATCH', body: { name, email, goal: 20 } })
      updateUser(res.user)
      setProfileMsg('Saved to your account.')
    } catch (err) {
      setProfileMsg(err.message)
    } finally {
      setBusy(false)
    }
  }

  const savePassword = async () => {
    setPassMsg('')
    try {
      await api('/me/password', { method: 'POST', body: pass })
      setPass({ current: '', next: '' })
      setPassMsg('Password updated.')
    } catch (err) {
      setPassMsg(err.message)
    }
  }

  const cls = user?.classKey ? user.classKey[0].toUpperCase() + user.classKey.slice(1) : 'Discovery'
  const initials = (user?.name || 'Learner').split(' ').map((p) => p[0]).join('').slice(0, 2).toUpperCase()
  const [prefs, setPrefs] = useState({
    weekly: true, streak: true, promotion: true, resources: false, product: false,
    adaptive: true, timer: true, voice: true, hints: true,
    contrast: false, captions: true, sound: false,
    twofa: false, sessions: true,
  })
  const set = (k) => (v) => setPrefs((p) => ({ ...p, [k]: v }))

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <span className="eyebrow">Account</span>
          <h1>Settings & <span className="grad-text">preferences</span></h1>
          <p>Tune the tutor to your needs: theme, timing, motion, notifications and security.</p>
        </div>
      </div>

      <div className="grid" style={{ gridTemplateColumns: '250px 1fr', gap: 20, alignItems: 'start' }}>
        <aside className="glass card" style={{ padding: 12, position: 'sticky', top: 84 }}>
          <div className="center" style={{ padding: '14px 8px 16px', borderBottom: '1px solid var(--line)', marginBottom: 8 }}>
            <div className="avatar lg" style={{ margin: '0 auto 10px' }}>{initials}</div>
            <div className="strong" style={{ fontSize: 13 }}>{user?.name || 'Learner'}</div>
            <div className="tiny dim">{user?.email || ''}</div>
            <span className="tag" style={{ color: 'var(--impostor)', marginTop: 8 }}>Level {user?.level ?? 1}</span>
          </div>
          <div className="col gap-3" style={{ gap: 3 }}>
            {tabs.map((t) => (
              <button
                key={t.key}
                className={`nav-item ${tab === t.key ? 'active' : ''}`}
                onClick={() => setTab(t.key)}
                style={{ width: '100%', border: 'none', background: tab === t.key ? undefined : 'transparent' }}
              >
                <Icon name={t.icon} />
                <span>{t.label}</span>
              </button>
            ))}
          </div>
        </aside>

        <div className="glass card card-lg">
          {tab === 'profile' && (
            <>
              <h2 style={{ fontSize: 18, marginBottom: 4 }}>Personal information</h2>
              <p className="small dim" style={{ marginBottom: 22 }}>This name appears on your dashboard and shared achievements.</p>
              <div className="row gap-16" style={{ marginBottom: 22, flexWrap: 'wrap' }}>
                <div className="avatar lg">{initials}</div>
                <div>
                  <div className="row gap-8">
                    <button className="btn btn-sm btn-outline"><Icon name="Upload" size={13} /> Change avatar</button>
                    <button className="btn btn-sm btn-ghost">Remove</button>
                  </div>
                  <p className="tiny dim" style={{ marginTop: 6 }}>PNG or JPG, up to 2 MB.</p>
                </div>
              </div>
              <div className="grid g2" style={{ gap: 16 }}>
                <div className="field"><label>Full name</label><input className="input" value={name} onChange={(e) => { setName(e.target.value); setProfileMsg('') }} /></div>
                <div className="field"><label>Email</label><input className="input" type="email" value={email} onChange={(e) => { setEmail(e.target.value); setProfileMsg('') }} /></div>
                <div className="field"><label>Timezone</label><select className="select" defaultValue="ist"><option value="ist">Asia/Kolkata (IST)</option><option value="utc">UTC</option><option value="est">America/New York</option></select></div>
                <div className="field"><label>Study goal</label><select className="select" defaultValue="20"><option value="10">10 minutes a day</option><option value="20">20 minutes a day</option><option value="40">40 minutes a day</option></select></div>
              </div>
              <div className="divider" />
              <h3 style={{ fontSize: 14, marginBottom: 12 }}>Learning identity</h3>
              <div className="row gap-10 wrap">
                <span className="class-pill" style={{ color: 'var(--impostor)', background: 'rgba(180,123,255,.12)', border: '1px solid rgba(180,123,255,.4)' }}><i /> {cls}</span>
                <span className="tiny dim">Class is set by assessment, not by choice.</span>
              </div>
              <div className="row gap-8" style={{ marginTop: 22, alignItems: 'center' }}>
                <button className="btn btn-primary btn-sm" onClick={saveProfile} disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button>
                <button className="btn btn-ghost btn-sm" onClick={() => { setName(user?.name || ''); setEmail(user?.email || ''); setProfileMsg('') }}>Cancel</button>
                {profileMsg && <span className="tiny" style={{ color: profileMsg.startsWith('Saved') ? 'var(--mastery)' : 'var(--blindspot)' }}>{profileMsg}</span>}
              </div>
            </>
          )}

          {tab === 'appearance' && (
            <>
              <h2 style={{ fontSize: 18, marginBottom: 4 }}>Appearance</h2>
              <p className="small dim" style={{ marginBottom: 20 }}>The choice is saved to your profile.</p>
              <div className="grid g2" style={{ gap: 14, marginBottom: 10 }}>
                {[
                  { k: 'dark', name: 'Deep Lab', desc: 'Navy base, neon accents', bg: '#0A0E1A', accent: '#00F0FF' },
                  { k: 'light', name: 'Soft Light', desc: 'White base, soft pastel accents', bg: '#F6F7FB', accent: '#4F46E5' },
                ].map((o) => (
                  <button
                    key={o.k}
                    className="glass"
                    onClick={() => setTheme(o.k)}
                    style={{ padding: 16, cursor: 'pointer', textAlign: 'left', borderColor: theme === o.k ? 'var(--cyan)' : 'var(--line)', boxShadow: theme === o.k ? '0 8px 24px -14px rgba(79,70,229,.5)' : 'none' }}
                  >
                    <div style={{ height: 74, borderRadius: 12, background: o.bg, border: '1px solid var(--line)', marginBottom: 12, position: 'relative', overflow: 'hidden' }}>
                      <div style={{ position: 'absolute', left: 10, top: 10, width: 60, height: 8, borderRadius: 9, background: o.accent }} />
                      <div style={{ position: 'absolute', left: 10, top: 26, width: 100, height: 5, borderRadius: 9, background: 'rgba(140,160,190,.4)' }} />
                      <div style={{ position: 'absolute', right: 10, bottom: 10, width: 44, height: 44, borderRadius: 12, border: `1px solid ${o.accent}` }} />
                    </div>
                    <div className="row-between">
                      <span className="strong" style={{ fontSize: 13 }}>{o.name}</span>
                      {theme === o.k && <Icon name="CheckCircle2" size={16} style={{ color: 'var(--cyan)' }} />}
                    </div>
                    <div className="tiny dim">{o.desc}</div>
                  </button>
                ))}
              </div>
              <div className="setting-row">
                <div><div className="t">Reduce motion</div><div className="d">Turns off page wipes, particles and looping animations.</div></div>
                <Toggle on={motion === 'reduced'} onChange={(v) => setMotion(v ? 'reduced' : 'full')} label="Reduce motion" />
              </div>
              <div className="setting-row">
                <div><div className="t">Lite mode</div><div className="d">Removes blur, glow and 3D backgrounds for low-end devices.</div></div>
                <Toggle on={lite} onChange={setLite} label="Lite mode" />
              </div>
              <div className="setting-row">
                <div><div className="t">High contrast text</div><div className="d">Raises text contrast above the AA minimum.</div></div>
                <Toggle on={prefs.contrast} onChange={set('contrast')} label="High contrast" />
              </div>
            </>
          )}

          {tab === 'notifications' && (
            <>
              <h2 style={{ fontSize: 18, marginBottom: 4 }}>Notifications</h2>
              <p className="small dim" style={{ marginBottom: 12 }}>Choose what reaches you.</p>
              {[
                ['weekly', 'Weekly progress report', 'A short summary of score, streak and focus areas.'],
                ['streak', 'Streak reminders', 'A nudge at 8 PM if you have not studied.'],
                ['promotion', 'Promotion exam ready', 'When a re-assessment unlocks.'],
                ['resources', 'New resources', 'When MT finds new videos or docs for your course.'],
                ['product', 'Product updates', 'New features in METACOGNITIVE AI TUTOR.'],
              ].map(([k, t, d]) => (
                <div className="setting-row" key={k}>
                  <div><div className="t">{t}</div><div className="d">{d}</div></div>
                  <Toggle on={prefs[k]} onChange={set(k)} label={t} />
                </div>
              ))}
            </>
          )}

          {tab === 'learning' && (
            <>
              <h2 style={{ fontSize: 18, marginBottom: 4 }}>Learning preferences</h2>
              <p className="small dim" style={{ marginBottom: 12 }}>These change how lessons are paced, not your class.</p>
              {[
                ['adaptive', 'Adaptive difficulty', 'Mix question difficulty to your running accuracy.'],
                ['timer', 'Show question timer', 'Hide the clock to reduce pressure. The timer still runs on the server.'],
                ['voice', 'Voice-first lessons', 'MT reads each lesson aloud when voice is available.'],
                ['hints', 'Offer hints first', 'Show a hint before revealing a full explanation.'],
              ].map(([k, t, d]) => (
                <div className="setting-row" key={k}>
                  <div><div className="t">{t}</div><div className="d">{d}</div></div>
                  <Toggle on={prefs[k]} onChange={set(k)} label={t} />
                </div>
              ))}
              <div className="field" style={{ marginTop: 18 }}>
                <label>Daily study goal</label>
                <select className="select" defaultValue="20"><option value="10">Light · 10 min</option><option value="20">Steady · 20 min</option><option value="40">Intense · 40 min</option></select>
              </div>
            </>
          )}

          {tab === 'accessibility' && (
            <>
              <h2 style={{ fontSize: 18, marginBottom: 4 }}>Accessibility</h2>
              <p className="small dim" style={{ marginBottom: 12 }}>METACOGNITIVE AI TUTOR aims for AA contrast and full keyboard support.</p>
              <div className="setting-row">
                <div><div className="t">Reduced motion</div><div className="d">Also follows the system setting by default.</div></div>
                <Toggle on={motion === 'reduced'} onChange={(v) => setMotion(v ? 'reduced' : 'full')} label="Reduced motion" />
              </div>
              <div className="setting-row">
                <div><div className="t">Live captions in voice mode</div><div className="d">Show a transcript while MT speaks.</div></div>
                <Toggle on={prefs.captions} onChange={set('captions')} label="Live captions" />
              </div>
              <div className="setting-row">
                <div><div className="t">Lite mode</div><div className="d">Keeps effects off and uses less memory.</div></div>
                <Toggle on={lite} onChange={setLite} label="Lite mode" />
              </div>
              <div className="setting-row">
                <div><div className="t">Keyboard shortcuts</div><div className="d">1–4 select answers, Enter moves next, Esc exits. <kbd className="kbd">?</kbd> shows the full list.</div></div>
                <Toggle on={prefs.sound} onChange={set('sound')} label="Interface sounds" />
              </div>
              <div className="callout" style={{ marginTop: 18 }}>
                Quiz layouts support keyboard navigation and screen readers. Tell us if something blocks you.
              </div>
            </>
          )}

          {tab === 'security' && (
            <>
              <h2 style={{ fontSize: 18, marginBottom: 4 }}>Security</h2>
              <p className="small dim" style={{ marginBottom: 12 }}>Protect your account and your records.</p>
              <div className="grid g2" style={{ gap: 14, marginBottom: 8 }}>
                <div className="field"><label>Current password</label><input className="input" type="password" placeholder="••••••••" value={pass.current} onChange={(e) => setPass((p) => ({ ...p, current: e.target.value }))} /></div>
                <div className="field"><label>New password</label><input className="input" type="password" placeholder="At least 8 characters" value={pass.next} onChange={(e) => setPass((p) => ({ ...p, next: e.target.value }))} /></div>
              </div>
              <div className="row gap-8" style={{ alignItems: 'center' }}>
                <button className="btn btn-primary btn-sm" onClick={savePassword}>Update password</button>
                {passMsg && <span className="tiny" style={{ color: passMsg.startsWith('Password') ? 'var(--mastery)' : 'var(--blindspot)' }}>{passMsg}</span>}
              </div>
              <div className="divider" />
              <div className="setting-row">
                <div><div className="t">Two-factor authentication</div><div className="d">Require a code from your authenticator app at sign-in.</div></div>
                <Toggle on={prefs.twofa} onChange={set('twofa')} label="Two-factor authentication" />
              </div>
              <div className="setting-row">
                <div><div className="t">Alert on new device</div><div className="d">Email me when a new device signs in.</div></div>
                <Toggle on={prefs.sessions} onChange={set('sessions')} label="New device alerts" />
              </div>
              <div className="divider" />
              <div className="row-between" style={{ marginBottom: 12 }}>
                <div><div className="t">Active sessions</div><div className="d">Windows · Chrome · this device</div></div>
                <span className="tag" style={{ color: 'var(--mastery)' }}>Current</span>
              </div>
              <button className="btn btn-sm btn-outline">Sign out other sessions</button>
              <div className="divider" />
              <div className="row-between">
                <div><div className="t" style={{ color: 'var(--blindspot)' }}>Delete account</div><div className="d">Removes courses, records and uploaded material.</div></div>
                <button className="btn btn-sm btn-outline" style={{ color: 'var(--blindspot)', borderColor: 'rgba(255,77,109,.4)' }}>Delete</button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
