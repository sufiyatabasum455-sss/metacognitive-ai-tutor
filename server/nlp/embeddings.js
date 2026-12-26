/* Local text embeddings. A hashing vectoriser over content words, word pairs and
   character trigrams. Deterministic, zero dependencies, works in Node and Workers.
   No external model and no API key are used. Swap in a hosted embedding model later:
   embed() is the only function the retriever needs. */
import { contentWords } from './preprocess.js'

export const EMBEDDING_DIM = 384

const fnv1a = (str) => {
  let h = 2166136261
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

const trigrams = (word) => {
  const padded = `^${word}$`
  const out = []
  for (let i = 0; i + 3 <= padded.length; i += 1) out.push(padded.slice(i, i + 3))
  return out
}

/** Turns text into a unit-length numeric vector of EMBEDDING_DIM values. */
export function embed(text) {
  const vector = new Float32Array(EMBEDDING_DIM)
  const words = contentWords(text)
  const add = (feature, weight) => {
    const h = fnv1a(feature)
    const sign = fnv1a(`sign:${feature}`) % 2 === 0 ? 1 : -1
    vector[h % EMBEDDING_DIM] += sign * weight
  }
  words.forEach((word, i) => {
    add(`w:${word}`, 1)
    if (i + 1 < words.length) add(`b:${word}_${words[i + 1]}`, 0.55)
    trigrams(word).forEach((g) => add(`g:${g}`, 0.35))
  })
  let norm = 0
  for (let i = 0; i < EMBEDDING_DIM; i += 1) norm += vector[i] * vector[i]
  norm = Math.sqrt(norm)
  if (norm > 0) {
    for (let i = 0; i < EMBEDDING_DIM; i += 1) vector[i] /= norm
  }
  return Array.from(vector, (v) => Math.round(v * 1e6) / 1e6)
}

/** Cosine similarity of two vectors from embed(). Returns 0 when either is empty. */
export function cosine(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return 0
  let dot = 0
  let na = 0
  let nb = 0
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i]
    na += a[i] * a[i]
    nb += b[i] * b[i]
  }
  if (!na || !nb) return 0
  return dot / Math.sqrt(na * nb)
}
