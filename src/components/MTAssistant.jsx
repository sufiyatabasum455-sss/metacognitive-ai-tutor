import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import Icon from '../lib/Icon'
import { api } from '../lib/api'
import { useAuth } from '../lib/useLocalState'
import { mtSuggestions } from '../data/mock'

const CLASS_HINT = {
  mastery: 'Your class is Mastery. Ask for hard cases and edge details.',
  impostor: 'Your class is Impostor. Answers come with proof of what you already know.',
  blindspot: 'Your class is Blind Spot. Answers name the common mix-up first.',
  discovery: 'Your class is Discovery. Answers come in simple steps.',
}

const greetingFor = (user) => {
  const first = String(user?.name || '').trim().split(/\s+/)[0]
  const hello = first ? `Hi ${first}. ` : 'Hi. '
  return `${hello}I am MT, your tutor. I answer from your lessons and your uploaded material, and I show the source below each answer. ${
    CLASS_HINT[user?.classKey] || CLASS_HINT.discovery
  } What should we work on?`
}

export default function MTAssistant() {
  const { user } = useAuth()
  const { pathname } = useLocation()
  const [open, setOpen] = useState(false)
  const [messages, setMessages] = useState(() => [{ from: 'mt', text: greetingFor(user), greet: true }])
  const [suggestions, setSuggestions] = useState(mtSuggestions.slice(0, 3))
  const [text, setText] = useState('')
  const [typing, setTyping] = useState(false)
  const [voice, setVoice] = useState(false)
  const [speaking, setSpeaking] = useState(false)
  const [failed, setFailed] = useState('')
  const bodyRef = useRef(null)
  const timer = useRef(null)

  const courseId = useMemo(() => {
    const seg = String(pathname || '').split('/').filter(Boolean)
    if (seg[0] === 'learn' || seg[0] === 'catalog') return decodeURIComponent(seg[1] || '')
    return ''
  }, [pathname])

  useEffect(() => {
    if (bodyRef.current) bodyRef.current.scrollTop = bodyRef.current.scrollHeight
  }, [messages, typing, open])

  /* The greeting uses the signed-in learner. It is replaced once the profile loads. */
  useEffect(() => {
    if (!user?.name) return
    setMessages((m) => (m.length === 1 && m[0].greet ? [{ from: 'mt', text: greetingFor(user), greet: true }] : m))
  }, [user?.name, user?.classKey])

  useEffect(() => () => clearTimeout(timer.current), [])

  const send = async (raw, retry = false) => {
    const value = String(raw ?? text).trim()
    if (!value || typing) return
    if (!retry) setMessages((m) => [...m, { from: 'me', text: value }])
    setText('')
    setFailed('')
    setTyping(true)
    const history = messages.filter((m) => !m.greet).slice(-6).map((m) => ({ from: m.from, text: m.text }))
    try {
      const data = await api('/mt/chat', { method: 'POST', body: { message: value, courseId, history } })
      setMessages((m) => [...m, { from: 'mt', text: data.reply, sources: data.sources || [] }])
      if (Array.isArray(data.suggestions) && data.suggestions.length) setSuggestions(data.suggestions.slice(0, 3))
      if (voice) {
        setSpeaking(true)
        timer.current = setTimeout(() => setSpeaking(false), 2600)
      }
    } catch (err) {
      setMessages((m) => [...m, { from: 'mt', text: err?.message || 'MT cannot answer right now.', error: true }])
      setFailed(value)
    } finally {
      setTyping(false)
    }
  }

  const letter = String(user?.name || 'You').trim()[0]?.toUpperCase() || 'Y'

  return (
    <>
      <button
        className="mt-fab"
        onClick={() => setOpen((o) => !o)}
        aria-label={open ? 'Close MT assistant' : 'Open MT assistant'}
        title="Ask MT"
      >
        <span className="ring1" />
        <span className="ring2" />
        <span className={speaking ? 'mt-orb speaking' : 'mt-orb'} style={{ width: 42, height: 42 }} />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            className="mt-panel glass"
            initial={{ opacity: 0, y: 18, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 14, scale: 0.97 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            role="dialog"
            aria-label="MT AI tutor chat"
          >
            <div className="mt-head">
              <span className={speaking ? 'mt-orb speaking' : 'mt-orb'} />
              <div className="grow">
                <div style={{ fontFamily: 'var(--font-display)', fontSize: 13.5, fontWeight: 600 }}>MT · Metacognitive Tutor</div>
                <div className="tiny" style={{ color: 'var(--mastery)', display: 'flex', alignItems: 'center', gap: 5 }}>
                  <span style={{ width: 5, height: 5, borderRadius: 9, background: 'currentColor', boxShadow: '0 0 8px currentColor' }} />
                  {voice ? 'Voice mode on' : 'Online · answers from your lessons'}
                </div>
              </div>
              <button className="icon-btn" onClick={() => setVoice((v) => !v)} title="Voice mode" aria-label="Toggle voice mode" style={voice ? { color: 'var(--cyan)', borderColor: 'rgba(79,70,229,.45)' } : undefined}>
                <Icon name={voice ? 'Mic' : 'MicOff'} size={16} />
              </button>
              <button className="icon-btn" onClick={() => setOpen(false)} aria-label="Close chat">
                <Icon name="X" size={16} />
              </button>
            </div>

            <div className="mt-body" ref={bodyRef}>
              {messages.map((m, i) => (
                <div key={i} className={`msg ${m.from === 'me' ? 'me' : 'mt'}`}>
                  <div className="av">{m.from === 'me' ? letter : 'MT'}</div>
                  <div className="bubble">
                    {m.text}
                    {m.sources?.length > 0 && (
                      <div style={{ marginTop: 8, display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        {m.sources.map((s, j) => (
                          <span
                            key={`${s.lessonId || s.title}-${j}`}
                            style={{
                              fontSize: 10.5,
                              color: 'var(--text-3)',
                              border: '1px solid rgba(148,163,184,.35)',
                              borderRadius: 999,
                              padding: '2px 8px',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                            }}
                          >
                            <Icon name={s.owner === 'upload' ? 'FileText' : 'BookOpen'} size={10} />
                            {s.title}
                          </span>
                        ))}
                      </div>
                    )}
                    {m.error && failed && (
                      <div style={{ marginTop: 8 }}>
                        <button type="button" className="btn btn-sm" onClick={() => send(failed, true)}>
                          Try again
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
              {typing && (
                <div className="msg mt">
                  <div className="av">MT</div>
                  <div className="bubble">
                    <span className="typing">
                      <i />
                      <i />
                      <i />
                    </span>
                  </div>
                </div>
              )}
            </div>

            <div className="suggest">
              {suggestions.map((s) => (
                <button key={s} onClick={() => send(s)}>
                  {s}
                </button>
              ))}
            </div>

            <form
              className="mt-input"
              onSubmit={(e) => {
                e.preventDefault()
                send()
              }}
            >
              <button type="button" className="icon-btn" aria-label="Start voice conversation" onClick={() => { setVoice(true); setSpeaking(true); setTimeout(() => setSpeaking(false), 2400) }}>
                <Icon name="Mic" size={16} />
              </button>
              <input
                className="input"
                placeholder="Ask MT anything…"
                value={text}
                onChange={(e) => setText(e.target.value)}
                aria-label="Message MT"
                maxLength={1000}
              />
              <button type="submit" className="btn btn-primary" style={{ padding: '0 14px', height: 38 }} aria-label="Send" disabled={typing}>
                <Icon name="Send" size={15} />
              </button>
            </form>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}
