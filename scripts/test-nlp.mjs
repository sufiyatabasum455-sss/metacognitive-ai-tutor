/* Checks for the NLP layer. Run: node scripts/test-nlp.mjs */
import assert from 'node:assert/strict'
import { cleanText, chunkText, extractKeywords } from '../server/nlp/preprocess.js'
import { embed, cosine, EMBEDDING_DIM } from '../server/nlp/embeddings.js'
import { classifyIntent, queryText } from '../server/nlp/intentClassifier.js'
import { prepareChat, parseChatBody, ownCoursesFromRows, answerChat } from '../server/nlp/chat.js'
import { extractAnswer } from '../server/nlp/tutor.js'
import { searchLibrary } from '../server/nlp/search.js'
import { allCourseChunks } from '../server/nlp/corpus.js'

let passed = 0
const check = (name, fn) => {
  try {
    fn()
    passed += 1
    console.log(`ok - ${name}`)
  } catch (err) {
    console.error(`FAIL - ${name}`)
    throw err
  }
}

check('cleanText normalises spaces and line breaks', () => {
  assert.equal(cleanText('  a   b\r\n\r\n\r\nc\u0007 '), 'a b\n\nc')
})

check('chunkText builds bounded chunks with overlap', () => {
  const sentences = Array.from({ length: 12 }, (_, i) => `Sentence number ${i + 1} explains one idea about stacks and queues.`).join(' ')
  const chunks = chunkText(sentences, { maxChars: 180, overlapSentences: 1 })
  assert.ok(chunks.length >= 3, 'expected several chunks')
  for (const c of chunks) assert.ok(c.content.length <= 260, `chunk too long: ${c.content.length}`)
})

check('extractKeywords returns real topics', () => {
  const words = extractKeywords('Encapsulation hides state. Encapsulation bundles data and methods.', 3)
  assert.equal(words[0], 'encapsulation')
})

check('embed returns a normalised vector', () => {
  const v = embed('recursion calls itself')
  assert.equal(v.length, EMBEDDING_DIM)
  const norm = Math.sqrt(v.reduce((s, x) => s + x * x, 0))
  assert.ok(Math.abs(norm - 1) < 0.01)
  assert.ok(cosine(v, embed('a recursive function calls itself')) > cosine(v, embed('banana bread recipe')))
})

check('intent classification covers the eight intents', () => {
  const cases = [
    ['Explain recursion simply.', 'explain'],
    ['Summarize this chapter.', 'summarize'],
    ['What is machine learning?', 'define'],
    ['Give me an example of a stack.', 'example'],
    ['Quiz me on this lesson.', 'quiz'],
    ['Is my answer correct?', 'check_answer'],
    ['What should I revise next?', 'study_guidance'],
    ['Explain the second point again.', 'clarify'],
  ]
  for (const [text, intent] of cases) {
    const got = classifyIntent(text)
    assert.equal(got.intent, intent, `${text} -> ${JSON.stringify(got)}`)
    assert.ok(got.confidence > 0.3, `low confidence for ${text}`)
  }
  assert.equal(classifyIntent('asdfgh').intent, 'clarify')
})

check('queryText removes intent words', () => {
  assert.equal(queryText('Explain recursion with an example'), 'recursion with an example')
  assert.equal(queryText('Quiz me on comprehensions'), 'comprehensions')
})

check('retrieval grounds MT in the real Python lesson', () => {
  const reply = answerChat({ message: 'What is a variable?', courseId: 'python', classKey: 'discovery', ownCourses: [], masteryRows: [] })
  assert.equal(reply.grounded, true)
  assert.ok(reply.sources.length > 0)
  assert.match(reply.sources[0].title, /Variables|Values|Types/i)
  assert.match(reply.reply, /From the lesson/)
})

check('retrieval finds an uploaded passage in other words', () => {
  const lessons = [
    {
      id: 'up1-l1',
      title: 'Stack Fundamentals',
      intro: 'A stack follows Last In, First Out order.',
      points: ['The newest item leaves first.'],
      sourceText: 'A stack follows Last In, First Out order. The newest item leaves first.',
      questions: [{ id: 'q1', text: 'Which order does a stack use?', options: ['FIFO', 'LIFO'], answer: 1, difficulty: 'easy' }],
    },
  ]
  const ownCourses = ownCoursesFromRows([{ id: 'up-1', title: 'Stacks', payload: JSON.stringify(lessons) }])
  const reply = answerChat({ message: 'Explain stacks', courseId: 'up-1', classKey: 'blindspot', ownCourses, masteryRows: [] })
  assert.equal(reply.grounded, true)
  assert.equal(reply.sources[0].owner, 'upload')
  assert.match(reply.reply, /Last In, First Out/)
})

check('unrelated questions are not answered with guesses', () => {
  const reply = answerChat({ message: 'What is the recipe for chocolate cake?', courseId: 'python', classKey: 'discovery', ownCourses: [], masteryRows: [] })
  assert.equal(reply.grounded, false)
  assert.equal(reply.sources.length, 0)
})

check('quiz intent returns a real lesson question without the key', () => {
  const reply = answerChat({ message: 'Quiz me on lists', courseId: 'python', classKey: 'mastery', ownCourses: [], masteryRows: [] })
  assert.equal(reply.intent, 'quiz')
  assert.ok(reply.quiz)
  assert.equal('answer' in reply.quiz, false)
})

check('study guidance uses real mastery records', () => {
  const reply = answerChat({
    message: 'What should I revise next?',
    courseId: 'python',
    classKey: 'discovery',
    ownCourses: [],
    masteryRows: [{ skill: 'python:py-vars', value: 0.31 }],
  })
  assert.equal(reply.intent, 'study_guidance')
  assert.match(reply.reply, /Variables, numbers and types/)
  assert.match(reply.reply, /31%/)
})

check('another learner cannot retrieve a course they do not own', () => {
  const res = prepareChat({ courseId: 'up-9', ownCourses: [], masteryRows: [] })
  assert.equal(res.status, 404)
})

check('chat body limits oversized input', () => {
  const parsed = parseChatBody({ message: 'x'.repeat(5000), history: Array.from({ length: 40 }, () => ({ text: 'y'.repeat(900) })) })
  assert.equal(parsed.message.length, 1000)
  assert.equal(parsed.history.length, 10)
  assert.ok(parsed.history.every((m) => m.text.length <= 500))
})

check('a topic from another course is found, and the course is named', () => {
  const reply = answerChat({ message: 'Explain recursion', courseId: 'python', classKey: 'blindspot', ownCourses: [], masteryRows: [] })
  assert.equal(reply.grounded, true)
  assert.equal(reply.sources[0].courseId, 'dsa')
  assert.match(reply.reply, /Data Structures & Algorithms/)
  assert.match(reply.reply, /Recursion and backtracking/)
})

check('a question that names the course lists its real lessons', () => {
  const reply = answerChat({ message: 'What is machine learning?', courseId: 'python', classKey: 'discovery', ownCourses: [], masteryRows: [] })
  assert.equal(reply.grounded, true)
  assert.match(reply.reply, /Machine Learning/)
  assert.match(reply.reply, /Overfitting and validation/)
})

check('a quiz question from another course is a real lesson question', () => {
  const reply = answerChat({ message: 'Quiz me on recursion', courseId: 'python', classKey: 'mastery', ownCourses: [], masteryRows: [] })
  assert.equal(reply.intent, 'quiz')
  assert.ok(reply.quiz)
  assert.equal(reply.quiz.courseId, 'dsa')
  assert.equal('answer' in reply.quiz, false)
})

check('extractAnswer keeps only the learner answer', () => {
  assert.equal(extractAnswer('Is my answer correct? A closure keeps the variable'), 'A closure keeps the variable')
  assert.equal(extractAnswer('A closure keeps the variable, is my answer correct?'), 'A closure keeps the variable')
  assert.equal(extractAnswer('Is my answer correct?'), '')
})

check('check_answer compares the answer words with the lesson sentence', () => {
  const reply = answerChat({
    message: 'Check my answer: closures keep a reference to the variable',
    courseId: 'js',
    classKey: 'blindspot',
    ownCourses: [],
    masteryRows: [],
  })
  assert.equal(reply.intent, 'check_answer')
  assert.equal(reply.grounded, true)
  assert.match(reply.reply, /key words/)
  assert.match(reply.reply, /not a full grade/)
  assert.match(reply.reply, /Closures keep a reference to the variable/)
  assert.equal(reply.sources[0].title, 'Functions, scope and closures')
})

check('check_answer asks for the answer when it is missing', () => {
  const reply = answerChat({ message: 'Is my answer correct?', courseId: 'js', classKey: 'discovery', ownCourses: [], masteryRows: [] })
  assert.equal(reply.grounded, false)
  assert.match(reply.reply, /Put your answer/)
})

check('library search finds a lesson from a word stem and names its course', () => {
  const results = searchLibrary('closures', allCourseChunks())
  assert.ok(results.length > 0)
  assert.equal(results[0].kind, 'lesson')
  assert.equal(results[0].title, 'Functions, scope and closures')
  assert.equal(results[0].courseTitle, 'JavaScript')
  assert.ok(results[0].lessonId)
  assert.match(results[0].snippet, /Closures keep a reference/)
})

check('library search returns a course when the query names the course', () => {
  const results = searchLibrary('machine learning', allCourseChunks())
  assert.equal(results[0].kind, 'course')
  assert.equal(results[0].courseId, 'ml')
})

check('library search drops weak matches', () => {
  assert.equal(searchLibrary('chocolate cake recipe', allCourseChunks()).length, 0)
})

console.log(`\n${passed} NLP checks passed`)
