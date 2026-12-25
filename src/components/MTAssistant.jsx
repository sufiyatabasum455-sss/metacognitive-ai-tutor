import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import Icon from '../lib/Icon'
import { mtReplies, mtSuggestions } from '../data/mock'

const seed = [
  {
    from: 'mt',
    text: 'Hi Sufiya. I am MT, your tutor. I can see your Impostor class needs proof of competence, so let us turn correct answers into calm ones. What should we work on?',
  },
]

export default function MTAssistant() {
  const [open, setOpen] = useState(false)
  const [messages, setMessages] = useState(seed)
  const [text, setText] = useState('')
  const [typing, setTyping] = useState(false)
  const [voice, setVoice] = useState(false)
  const [speaking, setSpeaking] = useState(false)
  const bodyRef = useRef(null)
  const replyIndex = useRef(0)
  const timer = useRef(null)

  useEffect(() => {
    if (bodyRef.current) bodyRef.current.scrollTop = bodyRef.current.scrollHeight
  }, [messages, typing, open])

  useEffect(() => () => clearTimeout(timer.current), [])

  const send = (raw) => {
    const value = (raw ?? text).trim()
    if (!value) return
    setMessages((m) => [...m, { from: 'me', text: value }])
    setText('')
    setTyping(true)
    timer.current = setTimeout(() => {
      setTyping(false)
      const reply = mtReplies[replyIndex.current % mtReplies.length]
      replyIndex.current += 1
      setMessages((m) => [...m, { from: 'mt', text: reply }])
      if (voice) {
        setSpeaking(true)
        timer.current = setTimeout(() => setSpeaking(false), 2600)
      }
    }, 1100)
  }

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
                  {voice ? 'Voice mode on' : 'Online · knows your class'}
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
                  <div className="av">{m.from === 'me' ? 'S' : 'MT'}</div>
                  <div className="bubble">{m.text}</div>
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
              {mtSuggestions.slice(0, 3).map((s) => (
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
              />
              <button type="submit" className="btn btn-primary" style={{ padding: '0 14px', height: 38 }} aria-label="Send">
                <Icon name="Send" size={15} />
              </button>
            </form>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}
