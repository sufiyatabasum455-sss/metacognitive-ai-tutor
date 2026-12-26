import { useMemo, useState } from 'react'
import Icon from '../lib/Icon'
import { SectionTitle } from './UI'
import { contentWords } from '../../server/nlp/preprocess.js'

/* Word stems match, so "closures" finds "closure" and "lists" finds "list". */
const sharesWord = (a, b) => a === b || (a.length >= 4 && b.length >= 4 && (a.startsWith(b) || b.startsWith(a)))

/* Study material built from the lesson text itself: notes, key points and code. */
export default function StudyMaterial({ study = [], accent = 'var(--cyan)', onOpen }) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(study[0]?.id || null)

  const items = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return study
    const terms = [...new Set(contentWords(q))]
    if (!terms.length) {
      return study.filter(
        (l) =>
          l.title.toLowerCase().includes(q) ||
          l.intro.toLowerCase().includes(q) ||
          (l.points || []).some((p) => p.toLowerCase().includes(q))
      )
    }
    const scored = []
    for (const l of study) {
      const titleTerms = [...new Set(contentWords(l.title || ''))]
      const bodyTerms = [...new Set(contentWords([l.intro || '', ...(l.points || [])].join(' ')))]
      let score = 0
      for (const term of terms) {
        if (titleTerms.some((t) => sharesWord(term, t))) score += 3
        else if (bodyTerms.some((t) => sharesWord(term, t))) score += 1
      }
      if (score > 0) scored.push({ l, score })
    }
    return scored.sort((a, b) => b.score - a.score).map((x) => x.l)
  }, [study, query])

  return (
    <div className="glass card">
      <SectionTitle
        title="Study material"
        action={<span className="tiny dim">{study.length} lessons · {study.reduce((s, l) => s + l.questionCount, 0)} questions</span>}
        style={{ marginBottom: 12 }}
      />

      <input
        className="input"
        style={{ marginBottom: 12 }}
        placeholder="Search these notes, for example: loop, closures, gradient"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        aria-label="Search study material"
      />

      {items.length === 0 && <div className="small dim">No lesson matches those words. Try another word.</div>}

      <div className="col gap-8">
        {items.map((l, i) => {
          const isOpen = open === l.id
          return (
            <div key={l.id} style={{ borderRadius: 14, border: '1px solid var(--line)', background: isOpen ? 'var(--surface)' : 'transparent', overflow: 'hidden' }}>
              <button
                className="row-between"
                onClick={() => setOpen(isOpen ? null : l.id)}
                style={{ width: '100%', padding: '12px 14px', background: 'none', border: 'none', cursor: 'pointer', textAlign: 'left' }}
                aria-expanded={isOpen}
              >
                <div className="row gap-10" style={{ minWidth: 0 }}>
                  <span style={{ width: 26, height: 26, borderRadius: 8, display: 'grid', placeItems: 'center', background: `${accent}18`, color: accent, flex: 'none', fontSize: 11.5, fontWeight: 600 }}>
                    {String(i + 1).padStart(2, '0')}
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 500 }}>{l.title}</div>
                    <div className="tiny dim">{l.level} · {l.minutes} min · {l.questionCount} questions</div>
                  </div>
                </div>
                <Icon name={isOpen ? 'ChevronUp' : 'ChevronDown'} size={15} style={{ color: 'var(--text-3)', flex: 'none' }} />
              </button>

              {isOpen && (
                <div style={{ padding: '0 14px 14px' }} className="col gap-10">
                  <p className="small" style={{ color: 'var(--text-2)', lineHeight: 1.65 }}>{l.intro}</p>
                  <div className="col gap-6">
                    {(l.points || []).map((p) => (
                      <div key={p} className="row" style={{ alignItems: 'flex-start', gap: 9 }}>
                        <span style={{ width: 18, height: 18, borderRadius: 6, display: 'grid', placeItems: 'center', background: `${accent}18`, color: accent, flex: 'none', marginTop: 1 }}>
                          <Icon name="Check" size={10} />
                        </span>
                        <span className="small" style={{ color: 'var(--text-2)' }}>{p}</span>
                      </div>
                    ))}
                  </div>
                  {l.code && <pre className="code" style={{ whiteSpace: 'pre-wrap' }}>{l.code}</pre>}
                  <div className="row gap-8 wrap">
                    <button className="btn btn-sm btn-outline" onClick={() => onOpen?.(l.id)}>
                      Open lesson <Icon name="ArrowRight" size={13} />
                    </button>
                    <span className="tiny dim">Read the notes, then answer the questions with a confidence rating.</span>
                  </div>
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
