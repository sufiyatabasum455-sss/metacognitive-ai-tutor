/* NLP text preprocessing shared by the Node server and the Cloudflare Worker.
   Plain JavaScript only: no Node APIs, no model files, no network calls.
   Pipeline: clean -> sections -> sentences -> chunks (with overlap) -> keywords. */

export const STOP_WORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'been', 'being', 'but', 'by', 'can', 'could', 'did', 'do',
  'does', 'doing', 'done', 'for', 'from', 'had', 'has', 'have', 'he', 'her', 'here', 'hers', 'him',
  'his', 'how', 'i', 'if', 'in', 'into', 'is', 'it', 'its', 'just', 'like', 'me', 'more', 'most', 'my',
  'no', 'not', 'of', 'on', 'one', 'only', 'or', 'other', 'our', 'out', 'over', 'own', 'same', 'she',
  'should', 'so', 'some', 'such', 'than', 'that', 'the', 'their', 'them', 'then', 'there', 'these',
  'they', 'this', 'those', 'to', 'too', 'under', 'up', 'us', 'use', 'used', 'using', 'very', 'was', 'we',
  'were', 'what', 'when', 'where', 'which', 'while', 'who', 'why', 'will', 'with', 'would', 'you',
  'your', 'about', 'after', 'again', 'all', 'also', 'because', 'before', 'between', 'both', 'during',
  'each', 'few', 'many', 'much', 'now', 'off', 'once', 'please', 'tell', 'give', 'show', 'want', 'need',
  'know', 'let', 'lets', 'make', 'makes', 'made', 'get', 'gets', 'say', 'says', 'said', 'see', 'thing',
  'things', 'something', 'anything', 'really', 'actually', 'explain', 'explanation', 'define',
  'definition', 'meaning', 'mean', 'means', 'summary', 'summarize', 'summarise', 'quiz', 'question',
  'questions', 'understand',
])

const cleanSpace = (s) => String(s || '').replace(/\s+/g, ' ').trim()

/** Removes control characters and normalises line breaks and spaces. */
export function cleanText(input) {
  return String(input || '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, ' ')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/** Lowercase text with punctuation replaced by spaces. Used for matching. */
export function normalizeText(input) {
  return cleanText(input)
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9\s-]/g, ' ')
    .replace(/-/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function tokenize(text) {
  const norm = normalizeText(text)
  return norm ? norm.split(' ') : []
}

/** Light suffix stripping so "learning" and "learns" meet at the same stem. */
export function stem(word) {
  let w = String(word || '').toLowerCase()
  if (w.length <= 3) return w
  if (w.endsWith('ies') && w.length > 4) return `${w.slice(0, -3)}y`
  if (w.endsWith('sses') || w.endsWith('ches') || w.endsWith('shes') || w.endsWith('xes') || w.endsWith('zes')) {
    return w.slice(0, -2)
  }
  if (w.endsWith('ing') && w.length > 5) return w.slice(0, -3)
  if (w.endsWith('ed') && w.length > 4) return w.slice(0, -2)
  if (w.endsWith('s') && !w.endsWith('ss') && w.length > 3) return w.slice(0, -1)
  return w
}

/** Content terms of a text: lowercase tokens without stop words, reduced to stems. */
export function contentWords(text) {
  return tokenize(text)
    .filter((w) => w.length > 2 && !STOP_WORDS.has(w))
    .map(stem)
    .filter((w) => w.length > 1 && !STOP_WORDS.has(w))
}

/** Splits text into sentences. Keeps short headings and code-free prose intact. */
export function splitSentences(text) {
  const flat = cleanText(text).replace(/\n+/g, ' ')
  if (!flat) return []
  return flat
    .split(/(?<=[.!?])\s+(?=[A-Z0-9"“'`(])/)
    .map((s) => s.trim())
    .filter(Boolean)
}

const looksLikeHeading = (line) =>
  /^#{1,4}\s+\S/.test(line) ||
  /^\d+[.)]\s+\S/.test(line) ||
  (line.length <= 70 && line.split(' ').length <= 9 && /^[A-Z0-9]/.test(line) && !/[.!?,;:]$/.test(line))

const headingTitle = (line) => line.replace(/^#{1,4}\s+/, '').replace(/^\d+[.)]\s+/, '').trim()

/** Splits text into sections. Blank-line blocks that look like headings start a new section. */
export function segmentSections(text) {
  const source = cleanText(text)
  if (!source) return []
  const blocks = source
    .split(/\n\s*\n/)
    .map((b) => b.replace(/\s*\n\s*/g, ' ').trim())
    .filter(Boolean)
  const sections = []
  let title = ''
  for (const block of blocks) {
    if (blocks.length > 1 && looksLikeHeading(block) && block !== blocks[blocks.length - 1]) {
      title = headingTitle(block)
      continue
    }
    sections.push({ title, text: block })
    title = ''
  }
  return sections
}

const splitLongSentence = (sentence, maxChars) => {
  if (sentence.length <= maxChars) return [sentence]
  const out = []
  let line = ''
  for (const word of sentence.split(' ')) {
    if (line && line.length + word.length + 1 > maxChars) {
      out.push(line)
      line = word
    } else {
      line = line ? `${line} ${word}` : word
    }
  }
  if (line) out.push(line)
  return out
}

/** Recursive-style splitter: sections -> sentences -> chunks of about maxChars with sentence overlap. */
export function chunkText(text, { maxChars = 800, overlapSentences = 1, minChars = 20 } = {}) {
  const sections = segmentSections(text)
  const chunks = []
  for (const section of sections) {
    const sentences = splitSentences(section.text).flatMap((s) => splitLongSentence(s, maxChars))
    if (!sentences.length) continue
    let buffer = []
    let size = 0
    const flush = (final) => {
      if (buffer.length) {
        const content = cleanSpace(buffer.join(' '))
        if (content.length >= minChars && !(chunks.length && chunks[chunks.length - 1].content === content)) {
          chunks.push({ index: chunks.length, heading: section.title || '', content })
        }
      }
      buffer = !final && overlapSentences > 0 ? buffer.slice(-overlapSentences) : []
      size = buffer.reduce((s, x) => s + x.length + 1, 0)
    }
    for (const sentence of sentences) {
      if (buffer.length && size + sentence.length + 1 > maxChars) flush(false)
      buffer.push(sentence)
      size += sentence.length + 1
    }
    flush(true)
  }
  return chunks
}

/** Most frequent content words of a text, in readable (unstemmed) form. */
export function extractKeywords(text, limit = 8) {
  const words = tokenize(text).filter((w) => w.length > 3 && !STOP_WORDS.has(w))
  const counts = new Map()
  for (const w of words) {
    const key = stem(w)
    const row = counts.get(key) || { word: w, count: 0 }
    row.count += 1
    if (w.length < row.word.length) row.word = w
    counts.set(key, row)
  }
  return [...counts.values()]
    .sort((a, b) => b.count - a.count || a.word.localeCompare(b.word))
    .slice(0, limit)
    .map((r) => r.word)
}
