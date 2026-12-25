/* Builds a private course from the text of a learner's own material.
   Lessons keep the learner's wording. Questions are made from that same text in the style of the
   knowledge-tracing algorithm of the learner's class:

   Mastery    (BKT)   -> challenge items, hardest wording first
   Impostor   (DKT)   -> evidence items, easy first, proof before doubt
   Blind Spot (GKT)   -> misconception traps: one altered sentence among true ones
   Discovery  (DIMKT) -> guided items with a letter hint

   Each lesson now carries many questions (cloze, context, true/false and trap items) plus a
   glossary and a YouTube search query, so a single uploaded page yields a rich course.
*/
import { algorithmFor } from '../algorithms.js'
import { defineTerm } from './glossary.js'

const STOP = new Set([
  'because', 'between', 'through', 'without', 'another', 'however', 'therefore', 'something', 'different',
  'example', 'examples', 'usually', 'learning', 'learners', 'should', 'would', 'could', 'their', 'there',
  'these', 'those', 'which', 'while', 'where', 'about', 'above', 'after', 'before', 'being', 'under',
  'other', 'every', 'always', 'never', 'often', 'first', 'second', 'called', 'using', 'makes',
])

const clean = (s) => s.replace(/\s+/g, ' ').trim()
const words = (s) => s.split(' ').filter(Boolean)

const sentencesOf = (text) =>
  clean(text)
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 20 && /[A-Za-z]/.test(s))

const isHeading = (line) =>
  /^#{1,4}\s+/.test(line) ||
  /^\d+[.)]\s+\S/.test(line) ||
  (/^[A-Za-z][^.!?]*$/.test(line) && words(line).length <= 9 && line.length <= 70)

function sectionsOf(text) {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  const sections = []
  let current = { title: '', text: '' }
  lines.forEach((line) => {
    if (isHeading(line)) {
      if (clean(current.text).length > 60) sections.push(current)
      current = { title: clean(line.replace(/^#{1,4}\s+/, '').replace(/^\d+[.)]\s+/, '')), text: '' }
    } else {
      current.text += ` ${line}`
    }
  })
  if (clean(current.text).length > 0) sections.push(current)

  const usable = sections.filter((s) => clean(s.text).length >= 60)
  if (usable.length >= 2) return usable.slice(0, 8)

  const all = sentencesOf(text)
  const parts = Math.min(8, Math.max(2, Math.round(all.length / 5)))
  const size = Math.ceil(all.length / parts)
  const chunks = []
  for (let i = 0; i < all.length; i += size) chunks.push({ title: '', text: all.slice(i, i + size).join(' ') })
  return chunks.filter((c) => clean(c.text).length >= 60).slice(0, 8)
}

function titleOf(section, index, fallback) {
  if (section.title && section.title.length >= 3) return section.title.slice(0, 70)
  const first = sentencesOf(section.text)[0] || fallback
  return `${words(first).slice(0, 6).join(' ').replace(/[.,;:]$/, '')}…`
}

const termsOf = (text) => {
  const found = new Map()
  words(text.replace(/[^A-Za-z\s-]/g, ' ')).forEach((raw) => {
    const w = raw.replace(/^-|-$/g, '')
    if (w.length < 5 || STOP.has(w.toLowerCase())) return
    found.set(w, (found.get(w) || 0) + 1)
  })
  return [...found.entries()].sort((a, b) => b[1] - a[1] || b[0].length - a[0].length).map(([w]) => w)
}

function clozeItem({ sentence, term, distractors, id, difficulty, style }) {
  const blanked = clean(sentence).replace(new RegExp(`\\b${term}\\b`), '____')
  const options = [...distractors]
  const seed = Number(String(id).replace(/\D/g, '')) || 0
  const answer = seed % Math.max(1, options.length + 1)
  options.splice(answer, 0, term)
  const source = blanked.length > 220 ? `${blanked.slice(0, 217)}…` : blanked
  const stems = {
    challenge: `Push further. In your material: “${source}”`,
    evidence: `Evidence check. Your material says: “${source}”`,
    misconception: `Spot the trap. In your material: “${source}”`,
    scaffold: `Step one. Your material says: “${source}”`,
  }
  const hint = style === 'scaffold' ? ` Hint: the missing word starts with “${term[0]}” and has ${term.length} letters.` : ''
  return {
    id,
    text: `${stems[style] || stems.evidence}${hint}`,
    options,
    answer,
    explanation: `Your material says: “${clean(sentence)}”`,
    difficulty,
    style,
  }
}

/* Blind Spot (GKT): one altered sentence, three true ones. */
function misconceptionItem({ sentences, termPool, sectionIndex, questionNo, id, difficulty }) {
  const picked = sentences.slice(0, 3).filter((s) => s.length <= 220)
  if (picked.length < 3) return null
  const target = picked[picked.length - 1]
  const realTerm = termsOf(target)[0]
  const fakeTerm = termPool.find((t) => t !== realTerm && !target.includes(t))
  if (!realTerm || !fakeTerm) return null
  const altered = target.replace(new RegExp(`\\b${realTerm}\\b`), fakeTerm)
  const wrongAt = (sectionIndex + questionNo) % 4
  const options = picked.map((s) => (s.length > 220 ? `${s.slice(0, 217)}…` : s))
  options.splice(wrongAt, 0, altered.length > 220 ? `${altered.slice(0, 217)}…` : altered)
  return {
    id,
    text: 'One of these sentences is NOT what your material says. Which one is false?',
    options,
    answer: wrongAt,
    explanation: `Your material says: “${clean(target)}”`,
    difficulty,
    style: 'misconception',
  }
}

/* Context item: which statement mentions the term? */
function contextItem({ term, sentences, id, difficulty, style }) {
  const pool = sentences.filter((s) => s.length <= 200)
  if (pool.length < 4) return null
  const correctSentence = pool.find((s) => new RegExp(`\\b${term}\\b`).test(s))
  if (!correctSentence) return null
  const others = pool.filter((s) => s !== correctSentence).slice(0, 6)
  const choices = [correctSentence]
  for (let i = 0; i < others.length && choices.length < 4; i += 1) {
    const cand = others[(i * 2 + term.length) % others.length]
    if (cand && !choices.includes(cand)) choices.push(cand)
  }
  if (choices.length < 4) return null
  /* Shuffle the answer position with the term length. */
  const answer = (term.length + choices.length) % choices.length
  const ordered = [...choices]
  const correct = ordered.splice(0, 1)[0]
  ordered.splice(answer, 0, correct)
  return {
    id,
    text: `Which statement from your material mentions “${term}”?`,
    options: ordered.map((s) => (s.length > 200 ? `${s.slice(0, 197)}…` : s)),
    answer,
    explanation: `Your material says: “${clean(correctSentence)}”`,
    difficulty,
    style,
  }
}

/* True / false item built from a real sentence. */
function trueFalseItem({ sentence, id, difficulty, style }) {
  const s = clean(sentence)
  if (s.length < 30 || s.length > 220) return null
  return {
    id,
    text: `True or false: “${s}”`,
    options: ['True — this is what your material says.', 'False — this is not in your material.'],
    answer: 0,
    explanation: `Your material says: “${s}”`,
    difficulty,
    style,
  }
}

const MIN_QUESTIONS = 4

const difficultyFor = (style, lessonIndex, easy) => {
  if (style === 'scaffold') return lessonIndex < 3 ? 'easy' : easy ? 'easy' : 'medium'
  if (style === 'challenge') return lessonIndex === 0 ? 'medium' : 'hard'
  return easy ? 'easy' : lessonIndex < 3 ? 'medium' : 'hard'
}

function questionsFor(section, lessonIndex, termPool, uploadId, lessonNo, style) {
  const sentences = sentencesOf(section.text).filter((s) => words(s).length >= 8)
  const picked = []
  const usedTerms = new Set()
  const MAX = 30

  const push = (q) => { if (q && picked.length < MAX) picked.push(q) }

  /* Cloze: one per (sentence, key term), up to two terms per sentence. */
  sentences.forEach((sentence) => {
    if (picked.length >= MAX) return
    const terms = termsOf(sentence).slice(0, 3)
    terms.forEach((term) => {
      if (picked.length >= MAX) return
      if (usedTerms.has(term)) return
      usedTerms.add(term)
      const distractors = termPool.filter((t) => t !== term).slice(0, 12)
      const pickedDistractors = []
      const startAt = (lessonIndex + picked.length) % Math.max(1, distractors.length)
      for (let i = 0; i < distractors.length && pickedDistractors.length < 3; i += 1) {
        const cand = distractors[(startAt + i) % distractors.length]
        if (cand && cand !== term && !pickedDistractors.includes(cand)) pickedDistractors.push(cand)
      }
      if (pickedDistractors.length < 3) return
      push(clozeItem({
        sentence,
        term,
        distractors: pickedDistractors,
        id: `up${uploadId}-l${lessonNo}-q${picked.length + 1}`,
        difficulty: difficultyFor(style, lessonIndex, lessonIndex < 2),
        style,
      }))
    })
  })

  /* Context: which statement mentions the term? */
  const topTerms = termsOf(section.text).slice(0, 6)
  topTerms.forEach((term) => {
    if (picked.length >= MAX) return
    push(contextItem({
      term,
      sentences,
      id: `up${uploadId}-l${lessonNo}-q${picked.length + 1}`,
      difficulty: difficultyFor(style, lessonIndex, true),
      style,
    }))
  })

  /* True / false checks on the real sentences. */
  sentences.slice(0, 10).forEach((sentence) => {
    if (picked.length >= MAX) return
    push(trueFalseItem({
      sentence,
      id: `up${uploadId}-l${lessonNo}-q${picked.length + 1}`,
      difficulty: 'easy',
      style,
    }))
  })

  /* Misconception trap (Blind Spot style), one per lesson when possible. */
  if (sentences.length >= 3 && picked.length < MAX) {
    const trap = misconceptionItem({
      sentences,
      termPool,
      sectionIndex: lessonIndex,
      questionNo: picked.length,
      id: `up${uploadId}-l${lessonNo}-q${picked.length + 1}`,
      difficulty: lessonIndex < 2 ? 'medium' : 'hard',
    })
    push(trap)
  }

  /* Every topic gets at least four questions, even when the uploaded text is short. */
  if (picked.length < MIN_QUESTIONS) {
    const pool = [...new Set([...termsOf(section.text), ...termPool])]
    const usable = sentences.length ? sentences : [clean(section.text)].filter(Boolean)
    const addUnique = (item) => {
      if (item && picked.length < MIN_QUESTIONS && !picked.some((p) => p.text === item.text)) picked.push(item)
    }
    for (const sentence of usable) {
      for (const term of termsOf(sentence)) {
        if (picked.length >= MIN_QUESTIONS) break
        const distractors = pool.filter((t) => t !== term).slice(0, 12)
        const chosen = []
        const startAt = (sentence.length + picked.length) % Math.max(1, distractors.length)
        for (let i = 0; i < distractors.length && chosen.length < 3; i += 1) {
          const cand = distractors[(startAt + i) % distractors.length]
          if (cand && cand !== term && !chosen.includes(cand)) chosen.push(cand)
        }
        if (chosen.length < 3) continue
        addUnique(
          clozeItem({
            sentence,
            term,
            distractors: chosen,
            id: `up${uploadId}-l${lessonNo}-q${picked.length + 1}`,
            difficulty: difficultyFor(style, lessonIndex, true),
            style,
          })
        )
      }
    }
    for (const sentence of usable) {
      if (picked.length >= MIN_QUESTIONS) break
      addUnique(
        trueFalseItem({
          sentence,
          id: `up${uploadId}-l${lessonNo}-q${picked.length + 1}`,
          difficulty: 'easy',
          style,
        })
      )
    }
  }

  return picked
}

export function buildCourseLessons(text, uploadId, { classKey = 'discovery' } = {}) {
  const source = clean(String(text || ''))
  if (source.length < 120) return []
  const algorithm = algorithmFor(classKey)
  const style = algorithm.questionStyle
  const termPool = termsOf(source)
  const sections = sectionsOf(text)
  const lessons = sections.map((section, i) => {
    const sentences = sentencesOf(section.text)
    const intro = sentences.slice(0, 2).join(' ') || clean(section.text).slice(0, 320)
    const points = sentences.slice(2, 6).map((s) => (s.length > 180 ? `${s.slice(0, 177)}…` : s))
    const glossary = termsOf(section.text).slice(0, 8).map((term) => ({
      term,
      sentence: defineTerm(term, sentences),
    }))
    const youtubeQuery = encodeURIComponent(`${titleOf(section, i, '')} ${termsOf(section.text).slice(0, 3).join(' ')}`.trim())
    const sourceText = clean(section.text)
    return {
      id: `up${uploadId}-l${i + 1}`,
      title: titleOf(section, i, `Part ${i + 1}`),
      level: i === 0 ? 'Beginner' : i < 3 ? 'Intermediate' : 'Advanced',
      minutes: 8 + i,
      intro: intro.length > 420 ? `${intro.slice(0, 417)}…` : intro,
      points: points.length ? points : [intro],
      glossary,
      youtubeQuery,
      sourceText,
      code: '',
      algorithm: algorithm.key,
      questionStyle: style,
      questions: questionsFor(section, i, termPool, uploadId, i + 1, style),
    }
  })
  const ordered = algorithm.order(lessons)
  return ordered.map((l, i) => ({ ...l, order: i + 1 }))
}

/* Rebuilds the question bank of one lesson for a given class algorithm.
   Used when a learner switches study mode (ASCEND / ANCHOR / PRISM / LANTERN). */
export function buildQuestionsForSection(sectionText, uploadId, lessonNo, classKey = 'discovery') {
  const algorithm = algorithmFor(classKey)
  const style = algorithm.questionStyle
  const termPool = termsOf(sectionText)
  const section = { title: '', text: sectionText }
  return questionsFor(section, Math.max(0, (lessonNo || 1) - 1), termPool, uploadId, lessonNo || 1, style)
}
