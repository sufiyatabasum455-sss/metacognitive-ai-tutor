/* Library search: finds lessons in the learner's courses with the same NLP pipeline as MT.
   Uses the retriever, so "closures" finds "closure", word stems match, and weak matches are
   dropped. A course name match returns the course itself. No mock results and no API key. */
import { rankChunks } from './retriever.js'
import { queryText } from './intentClassifier.js'
import { splitSentences, contentWords } from './preprocess.js'

const clip = (text, n = 140) => {
  const s = String(text || '').replace(/\s+/g, ' ').trim()
  return s.length > n ? `${s.slice(0, n - 1).replace(/[\s,;:.!?]+$/, '')}…` : s
}

const sharesWord = (a, b) => a === b || (a.length >= 4 && b.length >= 4 && (a.startsWith(b) || b.startsWith(a)))

/* The sentence of a lesson that best talks about the question words. */
function snippetOf(chunk, queryTerms) {
  const sentences = splitSentences(chunk.content)
  if (!sentences.length) return clip(chunk.content)
  let best = { sentence: sentences[0], hits: 0 }
  for (const sentence of sentences) {
    const words = contentWords(sentence)
    const hits = queryTerms.filter((t) => words.some((w) => sharesWord(t, w))).length
    if (hits > best.hits) best = { sentence, hits }
  }
  return clip(best.sentence)
}

/** Ranked list of lessons and courses for a search query.
    Returns [{ kind: 'lesson' | 'course', courseId, lessonId, title, courseTitle, snippet, owner, score }]. */
export function searchLibrary(query, chunks = [], { limit = 8 } = {}) {
  const raw = String(query || '').trim().slice(0, 200)
  if (raw.length < 2 || !Array.isArray(chunks) || !chunks.length) return []
  const q = queryText(raw)
  const ranked = rankChunks(q, chunks, { topK: limit * 2 })
  const queryTerms = [...new Set(contentWords(q))]
  const seen = new Set()
  const results = []
  for (const chunk of ranked) {
    /* One result per lesson, and one per course overview. */
    const key = chunk.overview ? `course:${chunk.courseId}` : `${chunk.courseId}:${chunk.lessonId}`
    if (seen.has(key)) continue
    seen.add(key)
    if (chunk.overview) {
      results.push({
        kind: 'course',
        courseId: chunk.courseId,
        lessonId: '',
        title: chunk.title,
        courseTitle: chunk.courseTitle || chunk.title,
        snippet: `Course with ${(chunk.lessonTitles || []).length} lessons`,
        owner: 'curriculum',
        score: chunk.score,
      })
    } else {
      results.push({
        kind: 'lesson',
        courseId: chunk.courseId,
        lessonId: chunk.lessonId,
        title: chunk.title,
        courseTitle: chunk.courseTitle || (chunk.owner === 'upload' ? 'Uploaded course' : ''),
        snippet: snippetOf(chunk, queryTerms),
        owner: chunk.owner,
        score: chunk.score,
      })
    }
    if (results.length >= limit) break
  }
  return results
}
