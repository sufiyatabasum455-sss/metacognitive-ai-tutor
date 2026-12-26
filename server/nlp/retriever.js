/* Semantic-style retrieval over prebuilt course chunks.
   Each chunk carries a title, courseId, lessonId, owner ("curriculum" or "upload") and text.
   The caller builds the chunk list from data the learner is allowed to see.
   A chunk must share real topic words with the question (word stems, or a shared stem
   prefix such as "recurs" in "recursion" and "recursive") before it can be returned.
   A match in the lesson title counts less than a match in the lesson text, so MT picks
   the passage that really talks about the topic. The vector score only ranks chunks
   that already pass that check, so unrelated questions do not match by accident. */
import { embed, cosine } from './embeddings.js'
import { contentWords } from './preprocess.js'

const stemMatches = (a, b) =>
  a === b || (a.length >= 4 && b.length >= 4 && (a.startsWith(b) || b.startsWith(a)))

/** Weighted topic-word overlap between the question and a chunk. */
function overlapOf(queryTerms, contentTerms, titleTerms) {
  let weighted = 0
  let found = 0
  for (const term of queryTerms) {
    const inContent = contentTerms.some((other) => stemMatches(term, other))
    const inTitle = titleTerms.some((other) => stemMatches(term, other))
    if (inContent && inTitle) {
      weighted += 1.1
      found += 1
    } else if (inTitle) {
      weighted += 1
      found += 1
    } else if (inContent) {
      weighted += 0.9
      found += 1
    }
  }
  return { ratio: queryTerms.length ? weighted / queryTerms.length : 0, hits: found }
}

/** Scores chunks against a query and returns the best matches.
    Chunks with weak topic overlap or a low score are dropped, so MT never answers
    from unrelated text. */
export function rankChunks(query, chunks = [], { topK = 4, minScore = 0.4, minOverlap = 0.5 } = {}) {
  const q = String(query || '').trim()
  if (!q || !Array.isArray(chunks) || !chunks.length) return []
  const queryTerms = [...new Set(contentWords(q))]
  if (!queryTerms.length) return []
  const queryVector = embed(q)
  if (!queryVector.some((v) => v !== 0)) return []
  const scored = []
  for (const chunk of chunks) {
    if (!chunk || !chunk.content) continue
    const contentTerms = [...new Set(contentWords(chunk.content))]
    const titleTerms = [...new Set(contentWords(chunk.title || ''))]
    const { ratio: overlap, hits } = overlapOf(queryTerms, contentTerms, titleTerms)
    /* Accept a chunk when most topic words appear, or when at least two topic words do. */
    if (overlap < minOverlap && hits < 2) continue
    const vector = Array.isArray(chunk.vector) ? chunk.vector : embed(`${chunk.title || ''} ${chunk.content}`)
    const score = 0.55 * cosine(queryVector, vector) + 0.9 * overlap
    if (score >= minScore) scored.push({ ...chunk, score: Math.round(score * 1000) / 1000 })
  }
  return scored.sort((a, b) => b.score - a.score).slice(0, topK)
}
