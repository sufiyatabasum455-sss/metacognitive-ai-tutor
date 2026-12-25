import { useMemo, useState } from 'react'
import CourseCard from '../components/CourseCard'
import OrbitCarousel from '../components/OrbitCarousel'
import { Empty, SectionTitle } from '../components/UI'
import Icon from '../lib/Icon'
import { categories, courses, featured } from '../data/mock'

export default function Catalog() {
  const [query, setQuery] = useState('')
  const [cat, setCat] = useState('all')

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return courses.filter(
      (c) =>
        (cat === 'all' || c.category === cat) &&
        (!q || c.title.toLowerCase().includes(q) || c.desc.toLowerCase().includes(q))
    )
  }, [query, cat])

  const orbitItems = featured.map((id) => courses.find((c) => c.id === id)).filter(Boolean).slice(0, 5)
  const featuredCards = featured.map((id) => courses.find((c) => c.id === id)).filter(Boolean).slice(0, 3)

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <span className="eyebrow">Library · {courses.length} courses</span>
          <h1>Explore the <span className="grad-text">concept catalog</span></h1>
          <p>Every course is a concept graph. Your class decides how the graph is presented to you.</p>
        </div>
        <div className="row gap-8">
          <button className="btn btn-sm btn-outline"><Icon name="Shuffle" size={14} /> Surprise me</button>
          <button className="btn btn-sm btn-primary"><Icon name="Bookmark" size={14} /> My list</button>
        </div>
      </div>

      <div className="glass" style={{ padding: 14, marginBottom: 20 }}>
        <div className="row wrap gap-12">
          <div className="input-wrap grow" style={{ minWidth: 240 }}>
            <span className="lead"><Icon name="Search" /></span>
            <input className="input" placeholder="Search Python, DSA, public speaking, Spanish…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search courses" />
          </div>
          <div className="row wrap gap-6">
            {categories.map((c) => (
              <button key={c.key} className={`chip ${cat === c.key ? 'active' : ''}`} onClick={() => setCat(c.key)}>
                {c.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="grid" style={{ gridTemplateColumns: '1.6fr 1fr', gap: 18, marginBottom: 24 }}>
        <OrbitCarousel items={orbitItems} />
        <div className="col gap-12">
          <div className="glass card grow" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
            <span className="eyebrow" style={{ color: 'var(--magenta)' }}>Recommended path</span>
            <h2 style={{ fontSize: 22, margin: '10px 0 8px' }}>Confidence Calibration Sprint</h2>
            <p className="small" style={{ color: 'var(--text-2)', lineHeight: 1.6 }}>
              A 14-day plan built for your Impostor class: short evidence rounds, prediction loops and weekly
              re-tests. 3 courses, 22 concepts.
            </p>
            <div className="row gap-8" style={{ marginTop: 16 }}>
              <button className="btn btn-primary btn-sm">Start sprint</button>
              <span className="tiny dim">14 days · ~12 min per day</span>
            </div>
          </div>
          <div className="glass card row gap-12">
            <div style={{ width: 42, height: 42, borderRadius: 12, display: 'grid', placeItems: 'center', background: 'rgba(163,255,18,.12)', color: 'var(--lime)' }}>
              <Icon name="Sparkles" size={20} />
            </div>
            <div>
              <div className="strong" style={{ fontSize: 13 }}>Fresh questions every attempt</div>
              <div className="tiny dim">Generated and deduplicated per concept</div>
            </div>
          </div>
        </div>
      </div>

      <SectionTitle title="Featured this week" action={<span className="tiny dim">Curated for level 14</span>} />
      <div className="grid g3" style={{ marginBottom: 28 }}>
        {featuredCards.map((c) => (
          <CourseCard key={c.id} course={c} />
        ))}
      </div>

      <SectionTitle
        title={cat === 'all' ? 'All courses' : categories.find((c) => c.key === cat)?.label}
        action={<span className="tiny dim">{filtered.length} results</span>}
      />

      {filtered.length === 0 ? (
        <div className="glass">
          <Empty
            icon="SearchX"
            title="No courses match that search"
            text="Try a different keyword, or clear the filters to see the full catalog."
            action={<button className="btn btn-outline btn-sm" onClick={() => { setQuery(''); setCat('all') }}>Clear filters</button>}
          />
        </div>
      ) : (
        <div className="grid g-auto">
          {filtered.map((c) => (
            <CourseCard key={c.id} course={c} />
          ))}
        </div>
      )}

      <div className="glass card" style={{ marginTop: 26, display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap', background: 'linear-gradient(120deg, rgba(79,70,229,.06), rgba(139,92,246,.05))' }}>
        <div style={{ width: 46, height: 46, borderRadius: 14, display: 'grid', placeItems: 'center', background: 'var(--surface-2)', color: 'var(--cyan)' }}>
          <Icon name="Upload" size={22} />
        </div>
        <div className="grow">
          <div className="strong">Have your own material?</div>
          <div className="tiny dim">Upload a PDF, DOCX or PPTX and MT builds a course from it.</div>
        </div>
        <a className="btn btn-sm btn-primary" href="/upload">Upload material</a>
      </div>
    </div>
  )
}
