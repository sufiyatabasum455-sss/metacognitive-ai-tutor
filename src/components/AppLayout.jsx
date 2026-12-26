import { useEffect, useRef, useState } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import Icon from '../lib/Icon'
import { Logo, ProgressBar } from './UI'
import MTAssistant from './MTAssistant'
import RewardToast from './RewardToast'
import { notifications } from '../data/mock'
import { cx } from '../lib/utils'
import { useAppearance, useAuth } from '../lib/useLocalState'
import { api } from '../lib/api'

const nav = [
  { group: 'Learn' },
  { to: '/dashboard', label: 'Dashboard', icon: 'LayoutDashboard' },
  { to: '/catalog', label: 'Explore Courses', icon: 'Compass' },
  { to: '/courses', label: 'My Courses', icon: 'BookOpen' },
  { to: '/assessments', label: 'Assessments', icon: 'Target', badge: '2' },
  { group: 'Insight' },
  { to: '/analysis', label: 'Learning Analysis', icon: 'ChartLine' },
  { to: '/achievements', label: 'Achievements', icon: 'Medal' },
  { to: '/badges', label: 'Badges', icon: 'Award' },
  { group: 'Account' },
  { to: '/settings', label: 'Settings', icon: 'Settings' },
]

const titles = {
  '/dashboard': 'Dashboard',
  '/catalog': 'Explore Courses',
  '/courses': 'My Courses',
  '/assessments': 'Assessments',
  '/analysis': 'Learning Analysis',
  '/achievements': 'Achievements',
  '/badges': 'Badges',
  '/settings': 'Settings',
}

export default function AppLayout({ children }) {
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [notifOpen, setNotifOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const [searchQ, setSearchQ] = useState('')
  const [hits, setHits] = useState([])
  const [searchOpen, setSearchOpen] = useState(false)
  const [searching, setSearching] = useState(false)
  const [searchDone, setSearchDone] = useState(false)
  const { user, signOut } = useAuth()
  const { theme, setTheme } = useAppearance()
  const location = useLocation()
  const navigate = useNavigate()
  const topRef = useRef(null)
  const searchRef = useRef(null)
  const searchSeq = useRef(0)

  useEffect(() => {
    setMobileOpen(false)
    setNotifOpen(false)
    setProfileOpen(false)
    setSearchOpen(false)
    setSearchQ('')
    setHits([])
    setSearchDone(false)
  }, [location.pathname])

  useEffect(() => {
    const onDoc = (e) => {
      if (topRef.current && !topRef.current.contains(e.target)) {
        setNotifOpen(false)
        setProfileOpen(false)
      }
      if (searchRef.current && !searchRef.current.contains(e.target)) setSearchOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    return () => document.removeEventListener('mousedown', onDoc)
  }, [])

  /* NLP library search over real lessons and the learner's own uploads, after a short pause. */
  useEffect(() => {
    const q = searchQ.trim()
    if (q.length < 2) {
      setHits([])
      setSearching(false)
      setSearchDone(false)
      return undefined
    }
    const seq = ++searchSeq.current
    setSearching(true)
    setSearchDone(false)
    const timer = setTimeout(() => {
      api('/library/search', { method: 'POST', body: { q } })
        .then((r) => {
          if (seq !== searchSeq.current) return
          setHits(r.results || [])
          setSearchDone(true)
          setSearchOpen(true)
        })
        .catch(() => {
          if (seq !== searchSeq.current) return
          setHits([])
          setSearchDone(true)
          setSearchOpen(true)
        })
        .finally(() => {
          if (seq === searchSeq.current) setSearching(false)
        })
    }, 250)
    return () => clearTimeout(timer)
  }, [searchQ])

  const openHit = (hit) => {
    if (!hit) return
    setSearchOpen(false)
    setSearchQ('')
    setHits([])
    setSearchDone(false)
    if (hit.kind === 'lesson') navigate(`/learn/${hit.courseId}?lesson=${encodeURIComponent(hit.lessonId)}`)
    else navigate(`/catalog/${hit.courseId}`)
  }

  const name = user?.name || 'Learner'
  const initials = name.split(' ').map((p) => p[0]).join('').slice(0, 2).toUpperCase()
  const xp = user?.xp ?? 0
  const level = user?.level ?? 1
  const classLabel = user?.classKey ? user.classKey[0].toUpperCase() + user.classKey.slice(1) : 'Discovery'
  const locked = !user?.detectionDone

  return (
    <div className="shell">
      {mobileOpen && (
        <div
          onClick={() => setMobileOpen(false)}
          style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,.35)', zIndex: 55, backdropFilter: 'blur(3px)' }}
          aria-hidden="true"
        />
      )}

      <aside className={cx('sidebar', collapsed && 'collapsed', mobileOpen && 'open')}>
        <div className="row-between" style={{ alignItems: 'center' }}>
          <Logo compact={collapsed} size={collapsed ? 38 : 40} />
        </div>

        <nav className="nav-group" aria-label="Main navigation">
          {nav.map((item, i) =>
            item.group ? (
              <div className="nav-label" key={`g-${i}`}>
                {item.group}
              </div>
            ) : (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) => cx('nav-item', isActive && 'active')}
                title={item.label}
              >
                <Icon name={item.icon} />
                <span>{item.label}</span>
                {locked && <Icon name="Lock" size={12} className="nav-lock" />}
                {!locked && item.badge && <span className="nav-badge">{item.badge}</span>}
              </NavLink>
            )
          )}
        </nav>

        <div className="sidebar-foot">
          <div className="card" style={{ padding: 12, marginBottom: 10, borderRadius: 14 }}>
            <div className="row-between" style={{ marginBottom: 7 }}>
              <span className="tiny" style={{ letterSpacing: '.1em', textTransform: 'uppercase', color: 'var(--text-3)' }}>
                Level {level}
              </span>
              <span className="tiny" style={{ color: 'var(--lime)' }}>{xp.toLocaleString()} XP</span>
            </div>
            <ProgressBar value={Math.min(100, Math.round(((xp % 600) / 600) * 100))} className="thin lime" />
          </div>
          <div className="sb-user" onClick={() => navigate('/settings')} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && navigate('/settings')}>
            <div className="avatar sm">{initials}</div>
            <div className="meta grow">
              <div className="n">{name}</div>
              <div className="r">{classLabel} · Level {level}</div>
            </div>
            <Icon name="ChevronsLeft" size={15} className="chev" style={{ color: 'var(--text-3)' }} />
          </div>
        </div>
      </aside>

      <div className="main">
        <header className="topbar" ref={topRef}>
          <button className="icon-btn" onClick={() => (window.innerWidth <= 860 ? setMobileOpen((o) => !o) : setCollapsed((c) => !c))} aria-label="Toggle navigation">
            <Icon name="PanelLeft" size={17} />
          </button>

          <div className="row" style={{ gap: 12 }}>
            <span className="eyebrow" style={{ display: 'none' }}>Metacognitive AI Tutor</span>
            <h2 style={{ fontSize: 16, fontWeight: 600 }}>{titles[location.pathname] || 'Metacognitive AI Tutor'}</h2>
          </div>

          <div className="top-search" ref={searchRef}>
            <div className="input-wrap">
              <span className="lead">
                <Icon name="Search" />
              </span>
              <input
                className="input"
                placeholder="Search courses, concepts, notes…"
                aria-label="Search"
                value={searchQ}
                onChange={(e) => {
                  setSearchQ(e.target.value)
                  if (e.target.value.trim().length >= 2) setSearchOpen(true)
                }}
                onFocus={() => {
                  if (searchQ.trim().length >= 2) setSearchOpen(true)
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setSearchOpen(false)
                  if (e.key === 'Enter' && hits.length) openHit(hits[0])
                }}
              />
            </div>
            {searchOpen && searchQ.trim().length >= 2 && (
              <div
                className="glass"
                style={{ position: 'absolute', top: 'calc(100% + 8px)', left: 0, right: 0, zIndex: 70, padding: 8, borderRadius: 14, maxHeight: 360, overflowY: 'auto' }}
              >
                {searching && <div className="tiny dim" style={{ padding: '8px 6px' }}>Searching your courses…</div>}
                {!searching && searchDone && hits.length === 0 && (
                  <div className="tiny dim" style={{ padding: '8px 6px' }}>No lesson matches those words. Try the exact term from your notes.</div>
                )}
                {!searching &&
                  hits.map((hit, i) => (
                    <button
                      key={`${hit.kind}-${hit.courseId}-${hit.lessonId || i}`}
                      type="button"
                      className="search-hit"
                      onClick={() => openHit(hit)}
                      style={{ width: '100%', textAlign: 'left', cursor: 'pointer', marginBottom: 6 }}
                    >
                      <div className="row-between" style={{ gap: 8 }}>
                        <span style={{ fontSize: 13, fontWeight: 500, color: 'var(--cyan)' }}>{hit.title}</span>
                        <span className="tiny dim">{hit.kind === 'course' ? 'Course' : hit.owner === 'upload' ? 'Your upload' : 'Lesson'}</span>
                      </div>
                      {hit.kind !== 'course' && hit.courseTitle && <div className="tiny dim">{hit.courseTitle}</div>}
                      {hit.snippet && (
                        <div className="tiny" style={{ color: 'var(--text-2)', marginTop: 3, lineHeight: 1.5 }}>{hit.snippet}</div>
                      )}
                    </button>
                  ))}
              </div>
            )}
          </div>

          <div className="topbar-right">
            <span className="kbd" style={{ padding: '3px 7px' }}>⌘K</span>
            <div style={{ position: 'relative' }}>
              <button className="icon-btn dot" onClick={() => { setNotifOpen((o) => !o); setProfileOpen(false) }} aria-label="Notifications" aria-expanded={notifOpen}>
                <Icon name="Bell" size={17} />
              </button>
              <AnimatePresence>
                {notifOpen && (
                  <motion.div className="menu glass" style={{ right: 0, top: 50, padding: 8 }} initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }}>
                    <div className="row-between" style={{ padding: '4px 6px 10px' }}>
                      <span className="strong small">Notifications</span>
                      <span className="tiny" style={{ color: 'var(--cyan)' }}>Mark all read</span>
                    </div>
                    <div className="notif-list">
                      {notifications.map((n) => (
                        <div className="notif" key={n.id}>
                          <span className="ico"><Icon name={n.icon} size={15} /></span>
                          <div>
                            <div style={{ fontSize: 12.5, fontWeight: 500 }}>{n.title}</div>
                            <div className="tiny dim">{n.meta}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            <div style={{ position: 'relative' }}>
              <div className="top-user" onClick={() => { setProfileOpen((o) => !o); setNotifOpen(false) }} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && setProfileOpen((o) => !o)}>
                <div className="avatar sm">{initials}</div>
                <span className="n">{name.split(' ')[0]}</span>
                <Icon name="ChevronDown" size={14} style={{ color: 'var(--text-3)' }} />
              </div>
              <AnimatePresence>
                {profileOpen && (
                  <motion.div className="menu" style={{ right: 0, top: 52 }} initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }}>
                    <div style={{ padding: '8px 11px 10px' }}>
                      <div className="strong" style={{ fontSize: 13 }}>{name}</div>
                      <div className="tiny dim">{user?.email || ''}</div>
                    </div>
                    <div className="menu-sep" />
                    <button onClick={() => navigate('/settings')}><Icon name="User" /> Profile</button>
                    <button onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
                      <Icon name={theme === 'dark' ? 'Sun' : 'Moon'} /> {theme === 'dark' ? 'Light mode' : 'Dark mode'}
                    </button>
                    <button onClick={() => navigate('/badges')}><Icon name="Award" /> My badges</button>
                    <div className="menu-sep" />
                    <button className="danger" onClick={async () => { await signOut(); navigate('/') }}><Icon name="LogOut" /> Sign out</button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </header>

        {/* A plain main: page changes are instant, so a slow exit can never hold the next page back. */}
        <main id="main-content" key={location.pathname}>
          {locked && (
            <div className="page">
              <div className="callout warn lock-banner">
                <Icon name="Lock" size={15} />
                <span>Finish the class detection exam to unlock every feature.</span>
                <button className="btn btn-sm btn-primary" onClick={() => navigate('/onboarding')}>Continue</button>
              </div>
            </div>
          )}
          {children}
        </main>
      </div>

      <MTAssistant />
      <RewardToast />
    </div>
  )
}
