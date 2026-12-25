import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import Icon from '../lib/Icon'
import { ProgressBar, SectionTitle } from '../components/UI'
import { api } from '../lib/api'
import { extractText, extOf, readable } from '../lib/extract'
import { useAuth } from '../lib/useLocalState'

const stages = [
  { key: 'scan', label: 'Reading your file', icon: 'ScanText', detail: 'Text layer, or OCR for scans and images' },
  { key: 'understand', label: 'Finding topics', icon: 'Brain', detail: 'Splitting the text into lessons' },
  { key: 'build', label: 'Building lessons', icon: 'Blocks', detail: 'Keeping your wording in the notes' },
  { key: 'quiz', label: 'Writing questions', icon: 'ListChecks', detail: 'Made in the style of your class algorithm' },
]

const methodLabel = { text: 'Text layer read', ocr: 'Read with OCR', office: 'Office file read', plain: 'Text file read', unsupported: 'Not readable' }

export default function Upload() {
  const [files, setFiles] = useState([])
  const [pasted, setPasted] = useState('')
  const [drag, setDrag] = useState(false)
  const [phase, setPhase] = useState('idle')
  const [step, setStep] = useState(0)
  const [results, setResults] = useState([])
  const [recent, setRecent] = useState([])
  const [error, setError] = useState('')
  const [plan, setPlan] = useState(null)
  const inputRef = useRef(null)
  const navigate = useNavigate()
  const { user } = useAuth()

  useEffect(() => {
    api('/uploads')
      .then((r) => setRecent(r.uploads))
      .catch(() => setRecent([]))
  }, [])

  const patch = (name, values) =>
    setFiles((list) => list.map((f) => (f.name === name ? { ...f, ...values } : f)))

  const addFiles = async (list) => {
    const picked = Array.from(list).slice(0, 6)
    const started = picked.map((f) => ({
      name: f.name,
      size: `${(f.size / 1024 / 1024).toFixed(1)} MB`,
      type: extOf(f.name),
      text: '',
      pages: 0,
      method: '',
      progress: 0,
      status: readable(f.name) ? 'reading' : 'unsupported',
    }))
    setFiles((old) => [...started, ...old].slice(0, 8))

    /* Files are read one by one: OCR is heavy, and every word stays in order. */
    for (let i = 0; i < picked.length; i += 1) {
      const file = picked[i]
      if (!readable(file.name)) continue
      try {
        const out = await extractText(file, (p) => patch(file.name, { progress: p }))
        patch(file.name, {
          text: out.text || '',
          pages: out.pages || 0,
          method: out.method,
          progress: 100,
          status: out.text ? 'ready' : 'empty',
        })
      } catch (err) {
        patch(file.name, { status: 'empty', method: 'unsupported', progress: 100, error: err.message })
      }
    }
  }

  const build = async () => {
    setPhase('processing')
    setStep(0)
    setError('')
    setResults([])
    const created = []
    const read = files.filter((f) => (f.text || '').length > 60)
    /* Pasted text alone is enough: it becomes a course called "My notes". */
    const list = read.length ? read : [{ name: 'My notes.txt', type: 'txt', text: pasted }]
    for (let i = 0; i < list.length; i += 1) {
      const f = list[i]
      try {
        const res = await api('/uploads', {
          method: 'POST',
          body: {
            filename: f.name,
            kind: f.type,
            text: [f.text, pasted].filter(Boolean).join('\n\n'),
            pages: f.pages || 12,
          },
        })
        created.push({ file: f.name, ...res })
        if (res.plan) setPlan(res.plan)
        if (res.uploads) setRecent(res.uploads)
      } catch (err) {
        setError(err.message)
      }
      setStep(Math.round(((i + 1) / Math.max(1, list.length)) * stages.length))
    }
    setResults(created)
    setPhase('done')
  }

  const reset = () => {
    setPhase('idle')
    setStep(0)
    setResults([])
    setFiles([])
    setPasted('')
  }

  const hasText = files.some((f) => (f.text || '').length > 120) || pasted.trim().length > 120
  const reading = files.some((f) => f.status === 'reading')
  const classKey = plan?.classKey || user?.classKey || 'discovery'

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <span className="eyebrow">Your own material</span>
          <h1>Turn notes into a <span className="grad-text">course</span></h1>
          <p>PDFs, scans, photos of a page and Office files are read here. MT builds lessons and questions in the style of your class algorithm.</p>
        </div>
        <span className="tag" style={{ color: 'var(--lime)' }}>Private to you</span>
      </div>

      <div className="grid" style={{ gridTemplateColumns: '1.6fr 1fr', gap: 18, marginBottom: 22 }}>
        <div>
          <div
            className={`dropzone ${drag ? 'drag' : ''}`}
            onDragOver={(e) => { e.preventDefault(); setDrag(true) }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => { e.preventDefault(); setDrag(false); addFiles(e.dataTransfer.files) }}
            onClick={() => inputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => e.key === 'Enter' && inputRef.current?.click()}
            aria-label="Drop study files here or browse"
          >
            <input ref={inputRef} type="file" multiple hidden onChange={(e) => addFiles(e.target.files)} accept=".pdf,.docx,.pptx,.txt,.md,.csv,.json,.html,.png,.jpg,.jpeg,.webp,.tiff" />
            <div className="ico"><Icon name="UploadCloud" size={26} /></div>
            <h3 style={{ fontSize: 17, marginBottom: 6 }}>Drop your study material here</h3>
            <p className="small" style={{ color: 'var(--text-3)', marginBottom: 14 }}>or click to browse — 25 MB per file</p>
            <div className="row gap-6 wrap" style={{ justifyContent: 'center' }}>
              {['PDF', 'SCAN', 'PNG', 'JPG', 'DOCX', 'PPTX', 'TXT'].map((t) => (
                <span key={t} className="tag" style={{ color: 'var(--text-3)', borderColor: 'var(--line-strong)', background: 'transparent' }}>{t}</span>
              ))}
            </div>
            <p className="tiny dim" style={{ marginTop: 12 }}>A scanned PDF or a photo is read with OCR. No text needs to be typed.</p>
          </div>

          <div className="field" style={{ marginTop: 16 }}>
            <label htmlFor="material-text">Or paste more text (optional)</label>
            <textarea
              id="material-text"
              className="textarea"
              style={{ minHeight: 100, fontSize: 12.5 }}
              placeholder="Paste extra notes or an outline. Headings become lessons."
              value={pasted}
              onChange={(e) => setPasted(e.target.value)}
            />
            <span className="tiny dim">{pasted.trim().length} characters pasted · 120 or more builds a course on its own</span>
          </div>

          <div className="mt-16 col gap-8">
            {files.map((f) => (
              <div key={f.name} className="file-chip">
                <span className="ico">
                  <Icon name={f.type === 'pdf' ? 'FileText' : f.type === 'pptx' ? 'Presentation' : f.type === 'docx' ? 'FileType' : 'FileText'} size={16} />
                </span>
                <div className="grow" style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.name}</div>
                  {f.status === 'reading' ? (
                    <div style={{ marginTop: 5 }}>
                      <div className="tiny" style={{ color: 'var(--cyan)', marginBottom: 4 }}>
                        {f.type === 'pdf' || f.method === 'ocr' ? 'Reading pages and OCR…' : 'Reading…'} {f.progress}%
                      </div>
                      <ProgressBar value={f.progress} className="thin" />
                    </div>
                  ) : (
                    <div className="tiny dim">
                      {f.size} ·{' '}
                      {f.status === 'unsupported'
                        ? 'This file type is not readable. Use a PDF, an image, DOCX, PPTX or text.'
                        : f.status === 'empty'
                          ? f.error
                            ? `Could not read this file: ${f.error}`
                            : 'No text found. Try a sharper photo or a larger scan.'
                          : `${(f.text || '').length.toLocaleString()} characters · ${methodLabel[f.method] || 'Read'}${f.pages ? ` · ${f.pages} page(s)` : ''}`}
                    </div>
                  )}
                </div>
                <button className="icon-btn" style={{ width: 30, height: 30 }} onClick={() => setFiles((x) => x.filter((y) => y.name !== f.name))} aria-label={`Remove ${f.name}`}>
                  <Icon name="X" size={14} />
                </button>
              </div>
            ))}
          </div>

          <div className="row gap-10 wrap" style={{ marginTop: 16 }}>
            <button className="btn btn-primary" onClick={build} disabled={(!files.length && !pasted.trim()) || phase === 'processing' || reading}>
              <Icon name="Sparkles" size={15} /> {phase === 'processing' ? 'Building…' : reading ? 'Reading files…' : 'Build my course'}
            </button>
            {phase === 'done' && (
              <button className="btn btn-outline" onClick={reset}>
                <Icon name="RotateCcw" size={14} /> Build another
              </button>
            )}
            <span className="tiny dim">{files.length ? `${files.length} file(s) selected` : pasted.trim() ? 'Text pasted' : 'Add a file or paste text'}</span>
          </div>

          {files.length > 0 && !hasText && !reading && (
            <div className="callout warn" style={{ marginTop: 12, fontSize: 12 }}>
              No text was read. Try a clearer photo of the page, or paste the text in the box above.
            </div>
          )}

          {error && <div className="callout danger" style={{ marginTop: 12 }}>{error}</div>}
        </div>

        <div className="glass card" style={{ alignSelf: 'start' }}>
          <SectionTitle title="Build steps" style={{ marginBottom: 14 }} />
          <div className="proc-steps" style={{ gridTemplateColumns: '1fr 1fr' }}>
            {stages.map((s, i) => {
              const state = phase === 'idle' ? 'idle' : i < step ? 'done' : i === step ? 'active' : 'idle'
              return (
                <div key={s.key} className={`proc-step ${state === 'active' ? 'active' : ''} ${state === 'done' ? 'done' : ''}`}>
                  <div className="row-between">
                    <span style={{ color: state === 'done' ? 'var(--mastery)' : state === 'active' ? 'var(--cyan)' : 'var(--text-3)' }}>
                      <Icon name={state === 'done' ? 'CheckCircle2' : s.icon} size={17} />
                    </span>
                    <span className="n">0{i + 1}</span>
                  </div>
                  <div className="t">{s.label}</div>
                  <div className="tiny dim" style={{ lineHeight: 1.4 }}>{s.detail}</div>
                </div>
              )
            })}
          </div>

          {phase !== 'idle' && (
            <div style={{ marginTop: 16 }}>
              <div className="row-between tiny dim" style={{ marginBottom: 6 }}>
                <span>{phase === 'done' ? 'Complete' : stages[Math.min(step, 3)].label}</span>
                <span>{Math.min(100, Math.round((step / stages.length) * 100))}%</span>
              </div>
              <ProgressBar value={Math.min(100, (step / stages.length) * 100)} className="thin" />
            </div>
          )}

          <div className="callout" style={{ marginTop: 16, fontSize: 12 }}>
            Your class (<b style={{ color: 'var(--cyan)' }}>{classKey}</b>) chooses the algorithm that writes the questions. Mastery gets hard challenges, Blind Spot gets trap questions, Discovery gets hints, Impostor gets proof items.
          </div>
        </div>
      </div>

      {results.length > 0 && (
        <motion.div className="col gap-12" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} style={{ marginBottom: 22 }}>
          {results.map((r) => (
            <div key={r.file} className="glass card" style={{ background: 'linear-gradient(130deg, rgba(79,70,229,.07), rgba(139,92,246,.05))' }}>
              <div className="row gap-10" style={{ marginBottom: 12 }}>
                <span style={{ width: 38, height: 38, borderRadius: 11, display: 'grid', placeItems: 'center', background: 'rgba(79,70,229,.1)', color: 'var(--cyan)' }}>
                  <Icon name={r.courseId ? 'Sparkles' : 'FileWarning'} size={18} />
                </span>
                <div>
                  <div className="eyebrow" style={{ color: r.courseId ? 'var(--cyan)' : 'var(--discovery)' }}>
                    {r.courseId ? 'Course ready' : 'Needs text'}
                  </div>
                  <h3 style={{ fontSize: 16 }}>{r.title || r.file}</h3>
                </div>
              </div>
              {r.courseId ? (
                <>
                  <p className="small" style={{ color: 'var(--text-2)', marginBottom: 6 }}>
                    {r.lessonCount} lessons · {r.questionCount} questions, built from your own text.
                  </p>
                  {r.plan && (
                    <p className="tiny dim" style={{ marginBottom: 14 }}>
                      Questions made by {r.plan.short} ({r.plan.model}) for the {r.plan.classKey} class.
                    </p>
                  )}
                  <div className="row gap-8 wrap">
                    <button className="btn btn-primary btn-sm" onClick={() => navigate(`/learn/${r.courseId}`)}>
                      <Icon name="Play" size={14} /> Start course
                    </button>
                    <button className="btn btn-outline btn-sm" onClick={() => navigate(`/catalog/${r.courseId}`)}>
                      <Icon name="ListTree" size={14} /> Course page
                    </button>
                  </div>
                </>
              ) : (
                <p className="small" style={{ color: 'var(--text-2)' }}>{r.warning || 'No readable text was found in this file.'}</p>
              )}
            </div>
          ))}
        </motion.div>
      )}

      <SectionTitle title="Recently ingested" action={<span className="tiny dim">Saved to your account</span>} />
      <div className="grid g3">
        {recent.length ? (
          recent.map((u) => (
            <div key={u.id} className="glass card card-hover">
              <div className="row gap-10" style={{ marginBottom: 12 }}>
                <span style={{ width: 34, height: 34, borderRadius: 10, display: 'grid', placeItems: 'center', background: 'var(--surface-2)', color: 'var(--magenta)' }}>
                  <Icon name="FileText" size={16} />
                </span>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 12.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{u.filename}</div>
                  <div className="tiny dim">{u.pages} pages · {u.status}</div>
                </div>
              </div>
              <div className="row-between tiny" style={{ marginBottom: 8 }}>
                <span className="dim">{u.kind?.toUpperCase() || 'FILE'}</span>
                <span>{new Date(u.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span>
              </div>
              {u.course_id ? (
                <button className="btn btn-sm btn-outline btn-block" onClick={() => navigate(`/catalog/${u.course_id}`)}>
                  Open course <Icon name="ArrowRight" size={13} />
                </button>
              ) : (
                <div className="tiny" style={{ color: 'var(--discovery)' }}>No text found. Add the file again with a clearer page.</div>
              )}
            </div>
          ))
        ) : (
          <div className="glass card" style={{ gridColumn: '1 / -1' }}>
            <p className="small dim">No uploads yet. Add a file and press Build my course.</p>
          </div>
        )}
      </div>
    </div>
  )
}
