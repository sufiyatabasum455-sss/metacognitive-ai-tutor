/* MT tutor engine. Takes a learner message, classifies intent, retrieves source passages
   from the learner's own courses, and builds a reply that stays grounded in that material.
   Every sentence in an explanation comes from the retrieved lesson text, so MT never
   invents course facts. Answers are framed with the learner's metacognitive class. */
import { classifyIntent, queryText } from './intentClassifier.js'
import { rankChunks } from './retriever.js'
import { splitSentences, contentWords, tokenize, stem, STOP_WORDS } from './preprocess.js'

const CLASS_FRAME = {
  mastery: {
    lead: 'Short answer.',
    tail: 'Push further: apply this rule to a new case, then try the hard item in the lesson quiz.',
    suggestions: ['Quiz me on this', 'Give me an example', 'Summarize this lesson'],
  },
  impostor: {
    lead: 'You already know part of this.',
    tail: 'You recalled the idea correctly. Trust your first answer on the next check.',
    suggestions: ['Quiz me on this', 'Explain it in smaller steps', 'Give me an example'],
  },
  blindspot: {
    lead: 'Check the common mix-up first.',
    tail: 'Feeling sure is not proof. Check each claim against the rule above.',
    suggestions: ['Quiz me on this', 'Explain it in smaller steps', 'What should I revise next?'],
  },
  discovery: {
    lead: 'Simple version.',
    tail: 'Read it once more, then say the idea in one line of your own words.',
    suggestions: ['Give me an example', 'Explain it again slowly', 'Quiz me on this'],
  },
}

const frameFor = (classKey) => CLASS_FRAME[classKey] || CLASS_FRAME.discovery

const SOURCE_LABEL = (chunk, currentCourseId = '') => {
  if (chunk.owner === 'upload') return `your material “${chunk.title}”`
  if (currentCourseId && chunk.courseId !== currentCourseId && chunk.courseTitle) {
    return `the ${chunk.courseTitle} lesson “${chunk.title}”`
  }
  return `the lesson “${chunk.title}”`
}

const STUDY_TAIL = {
  mastery: 'Do the hard item first and skip what you already know.',
  impostor: 'Start with one easy win to prove what you already know.',
  blindspot: 'Check the common mix-up in each item before you answer.',
  discovery: 'Start with the first lesson slowly, one step at a time.',
}

const clip = (text, n = 260) => {
  const s = String(text || '').replace(/\s+/g, ' ').trim()
  return s.length > n ? `${s.slice(0, n - 1).replace(/[\s,;:.!?]+$/, '')}…` : s
}

/** Picks the sentences of a chunk that best match the topic of the question.
    When no sentence contains a topic word, the first sentence is used. */
function bestSentences(chunk, queryTerms, limit = 2) {
  const all = splitSentences(chunk.content)
  const sentences = all.filter((s) => s.length >= 25)
  if (!sentences.length) return [clip(chunk.content)]
  const wanted = new Set(queryTerms)
  const rows = sentences.map((sentence, i) => ({
    sentence,
    i,
    hits: contentWords(sentence).filter((w) => wanted.has(w)).length,
  }))
  const matched = rows.filter((r) => r.hits > 0)
  if (!matched.length) {
    /* No sentence names the topic: use the opening sentences so the context stays whole. */
    return [clip(all.slice(0, 2).join(' '))]
  }
  const picked = matched
    .sort((a, b) => b.hits - a.hits || b.sentence.length - a.sentence.length)
    .slice(0, limit)
    .sort((a, b) => a.i - b.i)
  return picked.map((r) => clip(r.sentence))
}

const sameTerm = (a, b) => a === b || (a.length >= 4 && b.length >= 4 && (a.startsWith(b) || b.startsWith(a)))

/* Readable form of each content term, so a reply can name the missing words. */
function readableTerms(text) {
  const out = new Map()
  for (const word of tokenize(text)) {
    if (word.length <= 2 || STOP_WORDS.has(word)) continue
    const key = stem(word)
    if (key.length <= 1 || STOP_WORDS.has(key)) continue
    if (!out.has(key)) out.set(key, word)
  }
  return out
}

const ANSWER_LEAD = [
  /^\s*(is|was)\s+(my|this|the)\s+(answer|explanation)\s+(correct|right|ok|okay)\b\s*[?:,\-\u2013\u2014]*\s*/i,
  /^\s*(check|grade|mark|review)\s+(my|this|the)\s+(answer|work|explanation)\b\s*[?:,\-\u2013\u2014]*\s*/i,
  /^\s*(did|do)\s+i\s+(get|got)?\s*(this|it)?\s*(right|correct)?\b\s*[?:,\-\u2013\u2014]*\s*/i,
  /^\s*am\s+i\s+(right|correct)\b\s*[?:,\-\u2013\u2014]*\s*/i,
  /^\s*is\s+(it|this)\s+(correct|right)\b\s*[?:,\-\u2013\u2014]*\s*/i,
  /^\s*my\s+answer\s+(is\b)?\s*[?:,\-\u2013\u2014]*\s*/i,
  /^\s*answer\s*[:\-\u2013\u2014]\s*/i,
]

const ANSWER_TAIL =
  /\b(is\s+(my|this|the)\s+(answer|explanation)\s+(correct|right)|check\s+my\s+(answer|work|explanation)|am\s+i\s+(right|correct)|did\s+i\s+get\s+(it|this)?\s*right|is\s+(it|this)\s+(correct|right))\b[?.!\s]*$/i

/** Pulls the learner's own answer out of a check-answer message.
    Works when the answer comes after the question or before it. */
export function extractAnswer(message) {
  let text = String(message || '').trim()
  const tail = text.search(ANSWER_TAIL)
  if (tail > 12) {
    text = text.slice(0, tail)
  } else {
    for (let pass = 0; pass < 2; pass += 1) {
      for (const re of ANSWER_LEAD) text = text.replace(re, '')
    }
  }
  return text.replace(/^[\s,;:\-\u2013\u2014]+|[\s,;:\-\u2013\u2014?!.]+$/g, '').replace(/\s+/g, ' ').trim()
}

/** Compares a learner's answer with one lesson sentence by their content words.
    Returns share of answer terms found, and the readable terms that are missing. */
function compareWords(answer, sentence) {
  const mine = readableTerms(answer)
  const theirs = [...new Set(contentWords(sentence))]
  const terms = [...mine.keys()]
  if (!terms.length) return { overlap: 0, missing: [] }
  const missing = []
  let found = 0
  for (const term of terms) {
    if (theirs.some((other) => sameTerm(term, other))) found += 1
    else missing.push(mine.get(term))
  }
  return { overlap: found / terms.length, missing }
}

/* Source list for the UI: strongest first, one entry per lesson. */
const sourcesOf = (ranked) => {
  const seen = new Set()
  const out = []
  for (const c of ranked) {
    const key = `${c.courseId}:${c.lessonId}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push({ lessonId: c.lessonId, title: c.title, courseId: c.courseId, owner: c.owner, score: c.score })
    if (out.length >= 3) break
  }
  return out
}

/** Suggests a next step, using the real lesson title when one is available. */
function suggestionsFor(intent, classKey, top) {
  const frame = frameFor(classKey)
  const title = top?.title ? ` on ${clip(top.title, 40)}` : ''
  if (intent === 'quiz') return ['Explain this idea', 'Summarize this lesson', 'What should I revise next?']
  if (intent === 'summarize') return [`Quiz me${title}`, 'Give me an example', 'Explain it again slowly']
  if (intent === 'example') return [`Explain this idea`, `Quiz me${title}`, 'Summarize this lesson']
  return frame.suggestions
}

const noMatch = (intent, classKey, intentInfo, weakTopics = []) => {
  const frame = frameFor(classKey)
  return {
    reply: `${frame.lead} I could not find that topic in your current course or your uploaded material, so I will not guess. Try the exact term from your notes, open the lesson that covers it, or upload the material that has it.`,
    intent,
    confidence: intentInfo.confidence,
    grounded: false,
    sources: [],
    suggestions: weakTopics[0]?.title ? [`Explain ${weakTopics[0].title}`, 'What should I revise next?'] : frame.suggestions,
  }
}

function guidanceReply({ classKey, weakTopics = [], chunks = [], intentInfo, hasRecords = false }) {
  const frame = frameFor(classKey)
  const weak = weakTopics.filter((w) => w && w.title).slice(0, 3)
  if (!weak.length) {
    const why = hasRecords
      ? 'Your mastery records point to lessons that are not in your current courses.'
      : 'You have no mastery records yet.'
    return {
      reply: `${frame.lead} ${why} Finish one lesson quiz and I will point to the topic that needs work first.`,
      intent: 'study_guidance',
      confidence: intentInfo.confidence,
      grounded: true,
      sources: [],
      suggestions: ['What should I revise next?', 'Quiz me on my current lesson', 'Explain closures simply'],
    }
  }
  const [first, second, third] = weak
  const parts = [`Your lowest mastery is “${first.title}” at ${first.mastery}%. Start there: read the lesson step by step, then take its quiz.`]
  if (second) parts.push(`Next, revise “${second.title}” (${second.mastery}%).`)
  if (third) parts.push(`Then check “${third.title}” (${third.mastery}%).`)
  parts.push(STUDY_TAIL[classKey] || STUDY_TAIL.discovery)
  const related = chunks.filter((c) => c.lessonId === first.lessonId).slice(0, 1)
  return {
    reply: `${frame.lead} ${parts.join(' ')}`,
    intent: 'study_guidance',
    confidence: intentInfo.confidence,
    grounded: true,
    sources: sourcesOf(related.map((c) => ({ ...c, score: 1 }))),
    suggestions: [`Explain ${first.title}`, `Quiz me on ${first.title}`, 'What should I revise next?'],
  }
}

function quizReply({ ranked, frame, intentInfo, history = [] }) {
  const pool = []
  ranked.forEach((chunk) => {
    ;(chunk.questions || []).forEach((q) => pool.push({ ...q, title: chunk.title, lessonId: chunk.lessonId, courseId: chunk.courseId }))
  })
  if (!pool.length) return null
  const used = new Set((history || []).map((m) => String(m?.text || '')))
  const pick = pool.find((q) => ![...used].some((t) => t.includes(q.text))) || pool[0]
  const letters = ['A', 'B', 'C', 'D', 'E', 'F']
  const options = pick.options.map((o, i) => `${letters[i] || `${i + 1}.`}) ${clip(o, 90)}`).join('  ')
  return {
    reply: `${frame.lead} Practice question from “${pick.title}”: ${clip(pick.text, 240)}  ${options}  Answer it on your own first, then open the lesson quiz to check it.`,
    intent: 'quiz',
    confidence: intentInfo.confidence,
    grounded: true,
    sources: sourcesOf(ranked),
    suggestions: ['Explain this idea', 'Summarize this lesson', 'What should I revise next?'],
    quiz: {
      courseId: pick.courseId,
      lessonId: pick.lessonId,
      questionId: pick.id,
      lessonTitle: pick.title,
      text: pick.text,
      options: pick.options,
      difficulty: pick.difficulty,
    },
  }
}

/* Reply for a question that names the course itself, for example "What is machine learning?".
   It lists the real lesson titles and never adds facts that are not in the course. */
function overviewReply({ chunk, intent, classKey, intentInfo }) {
  const frame = frameFor(classKey)
  const titles = chunk.lessonTitles || []
  const list = titles.slice(0, 8).map((t) => `“${clip(t, 50)}”`).join(', ')
  const more = titles.length > 8 ? ` and ${titles.length - 8} more` : ''
  const first = titles[0]
  return {
    reply: `${frame.lead} “${chunk.title}” is a full course here with ${titles.length} lessons: ${list}${more}. Name a lesson to start, for example “Explain ${first}”.`,
    intent,
    confidence: intentInfo.confidence,
    grounded: true,
    sources: [],
    suggestions: first ? [`Explain ${first}`, `Quiz me on ${first}`, 'What should I revise next?'] : frame.suggestions,
  }
}

/** Main entry. Returns { reply, intent, confidence, grounded, sources, suggestions, quiz? }. */
export function tutorReply({ message, history = [], classKey = 'discovery', chunks = [], weakTopics = [], hasRecords = false, currentCourseId = '' } = {}) {
  const frame = frameFor(classKey)
  const intentInfo = classifyIntent(message)
  let intent = intentInfo.intent
  const query = queryText(message)

  if (intent === 'check_answer') {
    /* A word-level check against the lesson text. MT does not claim a full grade. */
    const answer = extractAnswer(message)
    if ([...readableTerms(answer)].length < 2) {
      return {
        reply: `${frame.lead} Put your answer in the same message and I will compare it with the lesson text. For example: “Check my answer: a closure keeps a reference to the variable.”`,
        intent: 'check_answer',
        confidence: intentInfo.confidence,
        grounded: false,
        sources: [],
        suggestions: frame.suggestions,
      }
    }
    const ranked = rankChunks(answer, chunks, { topK: 2 })
    if (!ranked.length) {
      return {
        reply: `${frame.lead} I only answer from your course material right now, and I could not find this topic there.`,
        intent: 'check_answer',
        confidence: intentInfo.confidence,
        grounded: false,
        sources: [],
        suggestions: frame.suggestions,
      }
    }
    const top = ranked[0]
    const label = SOURCE_LABEL(top, currentCourseId)
    const sentences = splitSentences(top.content).filter((s) => contentWords(s).length >= 3)
    let best = null
    for (const sentence of sentences) {
      const row = compareWords(answer, sentence)
      if (!best || row.overlap > best.overlap) best = { ...row, sentence }
    }
    if (!best) {
      return {
        reply: `${frame.lead} ${label} has no sentence to compare with. Open the lesson and read the rule before you answer.`,
        intent: 'check_answer',
        confidence: intentInfo.confidence,
        grounded: true,
        sources: sourcesOf(ranked),
        suggestions: frame.suggestions,
      }
    }
    const percent = Math.round(best.overlap * 100)
    let verdict
    if (best.overlap >= 0.6) {
      verdict = `Your answer uses ${percent}% of the key words from this lesson. Check that your meaning matches the sentence.`
    } else if (best.overlap >= 0.3) {
      const missing = best.missing.slice(0, 3).join(', ')
      verdict = `Your answer shares ${percent}% of its key words with this lesson.${missing ? ` Missing: ${missing}.` : ''} Check your meaning against the sentence.`
    } else {
      verdict = 'Your answer shares few key words with this lesson. Read the sentence and compare it with your answer.'
    }
    const quote = `From ${label}: “${clip(best.sentence, 260)}”`
    return {
      reply: `${frame.lead} ${verdict} ${quote} This is a word check, not a full grade.`,
      intent: 'check_answer',
      confidence: intentInfo.confidence,
      grounded: true,
      sources: sourcesOf(ranked),
      suggestions: frame.suggestions,
    }
  }

  if (intent === 'study_guidance') return guidanceReply({ classKey, weakTopics, chunks, intentInfo, hasRecords })

  const ranked = rankChunks(query, chunks, { topK: intent === 'summarize' ? 3 : 4 })
  if (!ranked.length) return noMatch(intent, classKey, intentInfo, weakTopics)

  if (intent === 'quiz') {
    const quiz = quizReply({ ranked, frame, intentInfo, history })
    if (quiz) return quiz
    intent = 'explain'
  }

  const top = ranked[0]
  const terms = contentWords(query)

  if (top.overview) return overviewReply({ chunk: top, intent, classKey, intentInfo })

  if (intent === 'summarize') {
    const points = ranked
      .map((chunk) => bestSentences(chunk, terms, 1)[0])
      .filter(Boolean)
      .slice(0, 3)
    const body = points.map((p, i) => `${i + 1}) ${p}`).join(' ')
    return {
      reply: `${frame.lead} Key points from ${SOURCE_LABEL(top, currentCourseId)}${ranked.length > 1 ? ' and related lessons' : ''}: ${body}`,
      intent: 'summarize',
      confidence: intentInfo.confidence,
      grounded: true,
      sources: sourcesOf(ranked),
      suggestions: suggestionsFor('summarize', classKey, top),
    }
  }

  if (intent === 'example') {
    const examples = []
    for (const chunk of ranked) {
      const sentences = splitSentences(chunk.content).filter((s) => /\b(example|for instance|such as|suppose|imagine|e\.g\.|for example)\b/i.test(s))
      examples.push(...sentences.slice(0, 1))
      if (examples.length >= 2) break
    }
    const code = ranked.map((c) => c.code).find(Boolean)
    if (examples.length || code) {
      const quote = examples.length ? `Examples from ${SOURCE_LABEL(top, currentCourseId)}: ${examples.map((e) => `“${clip(e)}”`).join(' ')}` : `Example from ${SOURCE_LABEL(top, currentCourseId)}:`
      const codePart = code ? ` Code: ${clip(code, 220)}` : ''
      return {
        reply: `${frame.lead} ${quote}${codePart} ${frame.tail}`,
        intent: 'example',
        confidence: intentInfo.confidence,
        grounded: true,
        sources: sourcesOf(ranked),
        suggestions: suggestionsFor('example', classKey, top),
      }
    }
    const body = bestSentences(top, terms, 2).join(' ')
    return {
      reply: `${frame.lead} ${SOURCE_LABEL(top, currentCourseId)} has no example sentence for this topic. Here is the rule it gives: “${body}” ${frame.tail}`,
      intent: 'example',
      confidence: intentInfo.confidence,
      grounded: true,
      sources: sourcesOf(ranked),
      suggestions: suggestionsFor('example', classKey, top),
    }
  }

  /* explain, define and clarify */
  const limit = intent === 'clarify' ? 3 : 2
  const picked = bestSentences(top, terms, limit)
  const body = picked.join(' ')
  const steps = intent === 'clarify' && picked.length > 1 ? ` In smaller steps: ${picked.map((s, i) => `${i + 1}) ${s}`).join(' ')}` : ''
  const reply = `${frame.lead} From ${SOURCE_LABEL(top, currentCourseId)}: “${body}”${steps} ${frame.tail}`
  return {
    reply: reply.replace(/\s+/g, ' ').trim(),
    intent,
    confidence: intentInfo.confidence,
    grounded: true,
    sources: sourcesOf(ranked),
    suggestions: suggestionsFor(intent, classKey, top),
  }
}
