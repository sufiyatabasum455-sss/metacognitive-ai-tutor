/* Evaluation of the NLP layer on a small hand-labelled question set.
   Run: node scripts/eval-nlp.mjs
   Each item calls answerChat(), the same function behind POST /api/mt/chat.
   Labels are written by hand from the lesson titles in server/content/tracks/.
   expect: null means the topic is in no course, so MT must not answer (grounded = false).
   expect.lesson: '' means the course overview (the question names the course itself). */
import { answerChat } from '../server/nlp/chat.js'

const QUESTIONS = [
  /* Questions asked inside the right course. */
  { group: 'in-course', q: 'What is a variable?', courseId: 'python', intent: 'define', expect: { courseId: 'python', lesson: 'Variables, numbers and types' } },
  { group: 'in-course', q: 'Explain list comprehensions', courseId: 'python', intent: 'explain', expect: { courseId: 'python', lesson: 'Lists and list comprehensions' } },
  { group: 'in-course', q: 'How does a for loop work?', courseId: 'python', intent: 'explain', expect: { courseId: 'python', lesson: 'Control flow and loops' } },
  { group: 'in-course', q: 'Explain closures', courseId: 'python', intent: 'explain', expect: { courseId: 'python', lesson: 'Functions, scope and closures' } },
  { group: 'in-course', q: 'What is a generator?', courseId: 'python', intent: 'define', expect: { courseId: 'python', lesson: 'Iterators and generators' } },
  { group: 'in-course', q: 'Explain classes and objects', courseId: 'python', intent: 'explain', expect: { courseId: 'python', lesson: 'Classes and objects' } },
  { group: 'in-course', q: 'What is the DOM?', courseId: 'js', intent: 'define', expect: { courseId: 'js', lesson: 'The DOM and events' } },
  { group: 'in-course', q: 'Explain promises', courseId: 'js', intent: 'explain', expect: { courseId: 'js', lesson: 'Promises and async/await' } },
  { group: 'in-course', q: 'What is Big-O?', courseId: 'dsa', intent: 'define', expect: { courseId: 'dsa', lesson: 'Big-O and growth' } },
  { group: 'in-course', q: 'What is a linked list?', courseId: 'dsa', intent: 'define', expect: { courseId: 'dsa', lesson: 'Linked lists, stacks and queues' } },
  { group: 'in-course', q: 'Explain binary search', courseId: 'dsa', intent: 'explain', expect: { courseId: 'dsa', lesson: 'Sorting and binary search' } },
  { group: 'in-course', q: 'Explain dynamic programming', courseId: 'dsa', intent: 'explain', expect: { courseId: 'dsa', lesson: 'Dynamic programming and greedy' } },
  { group: 'in-course', q: 'What is overfitting?', courseId: 'ml', intent: 'define', expect: { courseId: 'ml', lesson: 'Overfitting and validation' } },
  { group: 'in-course', q: 'Explain neural networks', courseId: 'ml', intent: 'explain', expect: { courseId: 'ml', lesson: 'Neural networks and training' } },
  { group: 'in-course', q: 'What is a confusion matrix?', courseId: 'ml', intent: 'define', expect: { courseId: 'ml', lesson: 'Metrics and confusion matrices' } },
  { group: 'in-course', q: 'What is an API?', courseId: 'web', intent: 'define', expect: { courseId: 'web', lesson: 'HTTP, APIs and the browser' } },
  { group: 'in-course', q: 'Explain React components and state', courseId: 'web', intent: 'explain', expect: { courseId: 'web', lesson: 'React components and state' } },
  { group: 'in-course', q: 'Explain prompt patterns', courseId: 'genai', intent: 'explain', expect: { courseId: 'genai', lesson: 'Prompt patterns' } },
  { group: 'in-course', q: 'What is retrieval and grounding?', courseId: 'genai', intent: 'define', expect: { courseId: 'genai', lesson: 'Retrieval and grounding' } },
  { group: 'in-course', q: 'What is grep?', courseId: 'linux', intent: 'define', expect: { courseId: 'linux', lesson: 'Text tools: grep, sed and awk' } },
  { group: 'in-course', q: 'What is systemd?', courseId: 'linux', intent: 'define', expect: { courseId: 'linux', lesson: 'Services, systemd and logs' } },
  { group: 'in-course', q: 'How do I write a clear email?', courseId: 'english', intent: 'explain', expect: { courseId: 'english', lesson: 'Clear email writing' } },
  { group: 'in-course', q: 'Explain tone and structure', courseId: 'english', intent: 'explain', expect: { courseId: 'english', lesson: 'Tone and structure' } },

  /* Questions asked in one course whose topic is taught in another course. */
  { group: 'cross-course', q: 'Explain recursion', courseId: 'python', intent: 'explain', expect: { courseId: 'dsa', lesson: 'Recursion and backtracking' } },
  { group: 'cross-course', q: 'What is a stack?', courseId: 'python', intent: 'define', expect: { courseId: 'dsa', lesson: 'Linked lists, stacks and queues' } },
  { group: 'cross-course', q: 'Explain overfitting', courseId: 'web', intent: 'explain', expect: { courseId: 'ml', lesson: 'Overfitting and validation' } },
  { group: 'cross-course', q: 'What is a hash map?', courseId: 'web', intent: 'define', expect: { courseId: 'dsa', lesson: 'Hash maps and sets' } },

  /* Questions that name the course itself. */
  { group: 'overview', q: 'What is machine learning?', courseId: 'ml', intent: 'define', expect: { courseId: 'ml', lesson: '' } },
  { group: 'overview', q: 'What is Linux?', courseId: 'linux', intent: 'define', expect: { courseId: 'linux', lesson: '' } },

  /* Topics that no course or upload covers: MT must not answer. */
  { group: 'refuse', q: 'What is the recipe for chocolate cake?', courseId: 'python', expect: null },
  { group: 'refuse', q: 'Who won the football match yesterday?', courseId: 'python', expect: null },
  { group: 'refuse', q: 'How does a computer learn using examples?', courseId: 'ml', expect: null },
  { group: 'refuse', q: 'Explain photosynthesis', courseId: 'web', expect: null },
  { group: 'refuse', q: 'What is the capital of France?', courseId: 'dsa', expect: null },
  { group: 'refuse', q: 'How do I fix my car engine?', courseId: 'english', expect: null },
]

const CLASS = 'discovery'
const run = (item) =>
  answerChat({ message: item.q, courseId: item.courseId, classKey: CLASS, ownCourses: [], masteryRows: [] })

/* Warm up once so the timing does not include module start-up. */
run(QUESTIONS[0])

const rows = []
for (const item of QUESTIONS) {
  const started = performance.now()
  const reply = run(item)
  const ms = performance.now() - started
  const top = reply.sources?.[0] || null
  let correct = false
  if (!item.expect) {
    correct = reply.grounded === false
  } else if (item.expect.lesson === '') {
    correct = reply.grounded === true && reply.sources.length === 0 && String(reply.reply).includes(item.expect.courseId === 'ml' ? 'Machine Learning' : 'Linux')
  } else {
    correct = reply.grounded === true && !!top && top.courseId === item.expect.courseId && top.title === item.expect.lesson
  }
  rows.push({ ...item, reply, top, correct, ms, intentOk: item.intent ? reply.intent === item.intent : null })
}

const pct = (a, b) => (b ? `${((a / b) * 100).toFixed(1)}%` : 'N/A')
const groupNames = ['in-course', 'cross-course', 'overview', 'refuse']
const summary = {}
for (const g of groupNames) {
  const list = rows.filter((r) => r.group === g)
  const ok = list.filter((r) => r.correct).length
  summary[g] = { n: list.length, ok, pct: pct(ok, list.length) }
  console.log(`${g}: ${ok}/${list.length} (${summary[g].pct})`)
  for (const r of list.filter((x) => !x.correct)) {
    console.log(`  MISS  [${r.courseId}] ${r.q} -> ${r.reply.intent} :: ${r.reply.reply.slice(0, 110)}`)
  }
}

const intentRows = rows.filter((r) => r.intent)
const intentOk = intentRows.filter((r) => r.intentOk).length
const times = rows.map((r) => r.ms).sort((a, b) => a - b)
const mean = times.reduce((s, x) => s + x, 0) / times.length
const total = rows.length
const totalOk = rows.filter((r) => r.correct).length
console.log(`intent: ${intentOk}/${intentRows.length} (${pct(intentOk, intentRows.length)})`)
console.log(`all: ${totalOk}/${total} (${pct(totalOk, total)})`)
console.log(`latency ms: mean ${mean.toFixed(2)}, median ${times[Math.floor(times.length / 2)].toFixed(2)}, max ${times[times.length - 1].toFixed(2)}`)
console.log(JSON.stringify({ summary, intent: { ok: intentOk, n: intentRows.length, pct: pct(intentOk, intentRows.length) }, total: { ok: totalOk, n: total, pct: pct(totalOk, total) }, latency: { mean: +mean.toFixed(2), median: +times[Math.floor(times.length / 2)].toFixed(2), max: +times[times.length - 1].toFixed(2) } }, null, 2))
