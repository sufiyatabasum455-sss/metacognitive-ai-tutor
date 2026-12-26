/* METACOGNITIVE AI TUTOR — API server.
   Grading, progress, notes and assessment records are stored per user in SQLite. */
import express from 'express'
import fs from 'node:fs'
import path from 'node:path'
import { db, one, all, run, now, addEvent, publicUser } from './db.js'
import { hashPassword, verifyPassword, createSession, authMiddleware, userFromRequest } from './auth.js'
import { pickQuestions, courseTrack, tracks } from './content/curriculum.js'
import { lessonsForUser, userCourses, metrics, overallBadges, courseBadges as courseBadgeSet, earnedMap, withEarned, syncBadges, recentUnlocks } from './badges.js'
import { buildCourseLessons, buildQuestionsForSection } from './content/uploadCourse.js'
import { algorithmFor, buildPath, classPlan } from './algorithms.js'
import { prepareQuestions, studyPlan, explanationFor } from './classStrategies.js'
import { updateMastery, masteryOf, confidenceScore, zoneFor, expectedSeconds, classFromZones, levelFromXp } from './tracing.js'
import { defineTerm, hasDefinition } from './content/glossary.js'
import { seedDemo } from './seed.js'
import { parseChatBody, ownCoursesFromRows, answerChat, createRateLimiter } from './nlp/chat.js'
import { allCourseChunks, uploadedChunks } from './nlp/corpus.js'
import { searchLibrary } from './nlp/search.js'

const app = express()

const VALID_CLASSES = new Set(['mastery', 'impostor', 'blindspot', 'discovery'])
const modeOf = (req) => {
  const m = String(req.query?.mode || req.query?.class || '').toLowerCase()
  return VALID_CLASSES.has(m) ? m : (req.user?.class_key || 'discovery')
}

/* Small in-memory cache for web search results. */
const searchCache = new Map()
const PORT = Number(process.env.PORT) || 5174
const root = path.resolve(import.meta.dirname, '..')

app.use(express.json({ limit: '1mb' }))
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', req.get('origin') || '*')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, PUT, DELETE, OPTIONS')
  if (req.method === 'OPTIONS') return res.sendStatus(204)
  next()
})

/* ---------- data helpers ---------- */

/* Progress rows belong to one account only. Lesson ids are shared across courses of one track,
   so a lesson is read from this account's own rows, never from another account. */
const doneLessons = (userId) => {
  const rows = all('SELECT lesson_id, best_score, done FROM lesson_progress WHERE user_id = ?', userId)
  const map = {}
  rows.forEach((r) => {
    map[r.lesson_id] = { done: !!r.done, score: r.best_score }
  })
  return map
}

const progressOf = (lessons, done) => {
  if (!lessons.length) return 0
  const finished = lessons.filter((l) => done[l.id]?.done).length
  return Math.round((finished / lessons.length) * 100)
}

const courseProgress = (userId, courseId) => progressOf(lessonsForUser(userId, courseId), doneLessons(userId))

const courseBadges = (userId, courseId) => {
  const done = doneLessons(userId)
  const scores = {}
  Object.entries(done).forEach(([id, v]) => {
    scores[id] = v.score
  })
  const doneSet = new Set(Object.keys(done).filter((id) => done[id].done))
  return courseBadgeSet({ lessons: lessonsForUser(userId, courseId) }, doneSet, scores)
}

const STOP_WORDS = new Set(['because', 'between', 'through', 'without', 'another', 'however', 'therefore', 'something', 'different', 'example', 'examples', 'usually', 'learning', 'learners', 'should', 'would', 'could', 'their', 'there', 'these', 'those', 'which', 'while', 'where', 'about', 'above', 'after', 'before', 'being', 'under', 'other', 'every', 'always', 'never', 'often', 'first', 'second', 'called', 'using', 'makes', 'points', 'keeps', 'runs', 'needs', 'gives', 'calls', 'uses', 'stops', 'turns', 'shows', 'starts', 'adds', 'takes', 'puts', 'builds', 'repeats', 'copies', 'means', 'comes', 'changes', 'sends', 'works', 'controls', 'stores', 'raises', 'handles', 'checks', 'gets', 'sets', 'with', 'that', 'when', 'from', 'into', 'each', 'once', 'only', 'same', 'back', 'line', 'many', 'work', 'small', 'case', 'full', 'short', 'need', 'whole', 'wrong', 'than', 'high', 'what', 'must', 'your', 'them', 'then', 'this', 'have', 'does', 'will', 'also', 'just', 'more', 'most', 'some', 'such', 'very', 'well', 'even', 'here', 'both', 'they', 'were', 'been', 'over', 'name', 'value', 'values', 'item', 'items', 'once'])

/* Key terms of a lesson. Known terms get a real, short definition from the glossary table;
   other terms get a short clause from the lesson that uses them, never the same whole sentence. */
const glossaryFor = (lesson) => {
  const sentences = (lesson?.intro ? [lesson.intro] : []).concat(lesson?.points || [])
  const text = sentences.join(' ')
  const words = text.replace(/[^A-Za-z\s-]/g, ' ').split(/\s+/).filter(Boolean)
  const counts = new Map()
  words.forEach((raw) => {
    const w = raw.replace(/^-|-$/g, '').toLowerCase()
    if (w.length < 4 || STOP_WORDS.has(w)) return
    counts.set(w, (counts.get(w) || 0) + 1)
  })
  const byFreq = (a, b) => b[1] - a[1] || b[0].length - a[0].length
  const entries = [...counts.entries()]
  const known = entries.filter(([w]) => hasDefinition(w)).sort(byFreq)
  const rest = entries.filter(([w]) => !hasDefinition(w)).sort(byFreq)
  /* Prefer real definitions, and never show the same explanation twice. */
  const out = []
  const seen = new Set()
  const add = (term) => {
    const sentence = defineTerm(term, sentences)
    const key = sentence.toLowerCase()
    if (!sentence || seen.has(key)) return
    seen.add(key)
    out.push({ term, sentence })
  }
  known.forEach(([term]) => { if (out.length < 6) add(term) })
  if (out.length < 4) rest.forEach(([term]) => { if (out.length < 4) add(term) })
  return out
}

/* Key-term explanations in the style of the learner's class. Each term also points to the
   real question of this lesson where the term is used. */
const GLOSSARY_LEAD = { mastery: 'Rule', impostor: 'You already know this', blindspot: 'Common mix-up', discovery: 'Simple idea' }
const GLOSSARY_USE = { mastery: 'Apply this rule in', impostor: 'Use what you know in', blindspot: 'Watch the trap in', discovery: 'You will see it in' }
const glossaryForClass = (classKey, glossary, bank) =>
  (glossary || []).map((g) => {
    const term = String(g.term || '')
    let q = null
    if (term) {
      const re = new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i')
      q = (bank || []).find((qq) => re.test(`${qq.text || ''} ${(qq.options || []).join(' ')} ${qq.explanation || ''}`))
    }
    const lead = GLOSSARY_LEAD[classKey] || 'Meaning'
    const raw = String(g.sentence || '')
    const sentence = raw.toLowerCase().startsWith(`${lead.toLowerCase()}:`) ? raw : `${lead}: ${raw}`
    return {
      ...g,
      sentence,
      use: q && q.text ? `${GLOSSARY_USE[classKey] || 'Use it'} in: “${String(q.text).trim()}”` : '',
    }
  })

const studyOf = (lessons, classKey, guideFor) =>
  lessons.map((l) => {
    const guide = guideFor ? guideFor(l) : null
    return {
      id: l.id,
      title: l.title,
      level: l.level,
      minutes: l.minutes,
      intro: guide ? guide.intro : l.intro,
      points: guide ? guide.points : l.points,
      code: l.code || '',
      questionCount: guide ? lessonQuestions(l, classKey).length : l.questions.length,
    }
  })

const lessonOf = (userId, courseId, lessonId) => lessonsForUser(userId, courseId).find((l) => l.id === lessonId) || null

/* The question bank for one lesson in one study mode. Uploaded lessons are rebuilt from their
   source text; the result is cached so switching modes stays fast. */
const questionCache = new Map()
const MAX_CACHE = 200
const lessonQuestions = (lesson, classKey) => {
  if (!lesson.sourceText) return prepareQuestions(classKey, lesson.questions || [])
  const key = `${lesson.id}:${classKey}`
  const hit = questionCache.get(key)
  if (hit) return hit
  const m = String(lesson.id).match(/^up(\d+)-l(\d+)$/)
  const uploadId = m ? Number(m[1]) : 0
  const lessonNo = m ? Number(m[2]) : 1
  const rebuilt = buildQuestionsForSection(lesson.sourceText, uploadId, lessonNo, classKey)
  const source = rebuilt && rebuilt.length ? rebuilt : (lesson.questions || [])
  const bank = prepareQuestions(classKey, source)
  if (questionCache.size >= MAX_CACHE) questionCache.clear()
  questionCache.set(key, bank)
  return bank
}

const courseCard = (userId, c, done) => ({
  id: c.id,
  title: c.title,
  desc: c.desc,
  category: c.category,
  level: c.level,
  modules: c.modules,
  rating: c.rating,
  learners: c.learners,
  accent: c.accent,
  icon: c.icon,
  custom: !!c.custom,
  track: c.custom ? 'your material' : courseTrack[c.id] || 'python',
  progress: progressOf(c.lessons, done),
  lessonCount: c.lessons.length,
  questionCount: c.lessons.reduce((s, l) => s + l.questions.length, 0),
})

/* Badge rewards are paid once and returned so the browser can celebrate them. */
const rewardState = (userId, levelBefore) => {
  const user = publicUser(refreshUser(userId))
  const { fresh } = syncBadges(userId, user, user.streak || 0)
  const after = publicUser(refreshUser(userId))
  return { fresh, user: after, levelUp: after.level > levelBefore ? after.level : 0 }
}

const userStats = (userId) => {
  const rows = all('SELECT correct, confidence, seconds, zone FROM answers WHERE user_id = ?', userId)
  const attempts = all('SELECT score, total, confidence, zone FROM attempts WHERE user_id = ?', userId)
  const total = rows.length + attempts.reduce((s, a) => s + (a.total || 0), 0)
  const correct =
    rows.filter((r) => r.correct).length + attempts.reduce((s, a) => s + (a.score || 0), 0)
  const confSum = rows.reduce((s, r) => s + r.confidence * 20, 0) + attempts.reduce((s, a) => s + (a.confidence || 0) * (a.total || 0), 0)
  const zones = { mastery: 0, impostor: 0, blindspot: 0, discovery: 0 }
  rows.forEach((r) => (zones[r.zone] += 1))
  attempts.forEach((a) => {
    if (a.zone) zones[a.zone] += 0
  })
  const accuracy = total ? Math.round((correct / total) * 100) : 0
  const confidence = total ? Math.round(confSum / total) : 0
  const lessonsDone = all('SELECT COUNT(*) n FROM lesson_progress WHERE user_id = ? AND done = 1', userId)[0].n
  return { total, correct, accuracy, confidence, calibration: Math.abs(accuracy - confidence), zones, lessonsDone, quizzes: attempts.length }
}

const streakOf = (userId) => {
  const days = new Set(
    all(
      `SELECT substr(created_at, 1, 10) d FROM answers WHERE user_id = ?
       UNION SELECT substr(created_at, 1, 10) FROM attempts WHERE user_id = ?
       UNION SELECT substr(created_at, 1, 10) FROM events WHERE user_id = ?`,
      userId,
      userId,
      userId
    ).map((r) => r.d)
  )
  if (!days.size) return 0
  let streak = 0
  const d = new Date()
  const iso = (dt) => dt.toISOString().slice(0, 10)
  if (!days.has(iso(d))) d.setDate(d.getDate() - 1)
  while (days.has(iso(d))) {
    streak += 1
    d.setDate(d.getDate() - 1)
  }
  return streak
}

const refreshUser = (userId) => {
  const u = one('SELECT * FROM users WHERE id = ?', userId)
  const streak = streakOf(userId)
  const level = levelFromXp(u.xp)
  if (u.streak !== streak || u.level !== level) {
    run('UPDATE users SET streak = ?, level = ? WHERE id = ?', streak, level, userId)
    return one('SELECT * FROM users WHERE id = ?', userId)
  }
  return u
}

/* ---------- auth ---------- */
const emailOk = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)

app.post('/api/auth/signup', (req, res) => {
  const name = String(req.body?.name || '').trim()
  const email = String(req.body?.email || '').trim().toLowerCase()
  const password = String(req.body?.password || '')
  if (name.length < 2) return res.status(400).json({ error: 'Enter your name.' })
  if (!emailOk(email)) return res.status(400).json({ error: 'Enter a valid email address.' })
  if (password.length < 6) return res.status(400).json({ error: 'Use a password of 6 or more characters.' })
  if (one('SELECT id FROM users WHERE email = ?', email)) return res.status(409).json({ error: 'This email already has an account. Sign in instead.' })
  const { hash, salt } = hashPassword(password)
  const info = run(
    'INSERT INTO users (name, email, pass_hash, salt, class_key, xp, level, created_at) VALUES (?,?,?,?,?,?,?,?)',
    name,
    email,
    hash,
    salt,
    'discovery',
    0,
    1,
    now()
  )
  const userId = Number(info.lastInsertRowid)
  addEvent(userId, 'user', 'Account created', 'Take the detection quiz to find your class.', '#4f46e5')
  const token = createSession(userId)
  res.json({ token, user: publicUser(refreshUser(userId)), newUser: true })
})

app.post('/api/auth/login', (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase()
  const password = String(req.body?.password || '')
  const user = one('SELECT * FROM users WHERE email = ?', email)
  if (!user || !verifyPassword(password, user.salt, user.pass_hash)) {
    return res.status(401).json({ error: 'Email or password is not correct.' })
  }
  const token = createSession(user.id)
  res.json({ token, user: publicUser(refreshUser(user.id)) })
})

app.get('/api/auth/me', authMiddleware, (req, res) => {
  res.json({ user: publicUser(refreshUser(req.user.id)) })
})

app.post('/api/auth/logout', authMiddleware, (req, res) => {
  const header = req.get('authorization') || ''
  const token = header.startsWith('Bearer ') ? header.slice(7) : ''
  run('DELETE FROM sessions WHERE token = ?', token)
  res.json({ ok: true })
})

/* ---------- courses ---------- */
app.get('/api/courses', authMiddleware, (req, res) => {
  const done = doneLessons(req.user.id)
  res.json({ courses: userCourses(req.user.id).map((c) => courseCard(req.user.id, c, done)) })
})

app.get('/api/courses/:id', authMiddleware, (req, res) => {
  const found = userCourses(req.user.id).find((c) => c.id === req.params.id)
  if (!found) return res.status(404).json({ error: 'Course not found.' })
  const lessons = found.lessons
  const done = doneLessons(req.user.id)
  const classKey = modeOf(req)
  const plan = classPlan(classKey)
  const algorithm = algorithmFor(classKey)
  const masteryMap = {}
  lessons.forEach((l) => {
    masteryMap[l.id] = masteryOf(req.user.id, `${found.id}:${l.id}`)
  })
  res.json({
    plan,
    path: buildPath({ algorithm, lessons, mastery: masteryMap, done }),
    course: { ...courseCard(req.user.id, found, done), desc: found.desc },
    lessons: lessons.map((l) => ({
      id: l.id,
      title: l.title,
      minutes: l.minutes,
      done: !!done[l.id]?.done,
      bestScore: done[l.id]?.score || 0,
      questions: l.questions.length,
      mastery: Math.round(masteryOf(req.user.id, `${found.id}:${l.id}`) * 100),
    })),
    study: studyOf(lessons, classKey, (l) => studyPlan(classKey, l)),
    badges: courseBadges(req.user.id, found.id),
    bookmarked: !!one('SELECT 1 FROM bookmarks WHERE user_id = ? AND course_id = ?', req.user.id, found.id),
  })
})

app.get('/api/courses/:id/lessons/:lessonId', authMiddleware, (req, res) => {
  const lesson = lessonOf(req.user.id, req.params.id, req.params.lessonId)
  if (!lesson) return res.status(404).json({ error: 'Lesson not found.' })
  const progress = one('SELECT * FROM lesson_progress WHERE user_id = ? AND lesson_id = ?', req.user.id, lesson.id)
  const note = one('SELECT body FROM notes WHERE user_id = ? AND lesson_id = ?', req.user.id, lesson.id)
  const classKey = modeOf(req)
  const plan = classPlan(classKey)
  /* The four class algorithms build the same text into four different study formats,
     and the glossary is tied to the real questions of this lesson in this class. */
  const bank = lessonQuestions(lesson, classKey)
  const guide = studyPlan(classKey, lesson, bank)
  const glossary = glossaryForClass(classKey, lesson.glossary || glossaryFor(lesson), bank)
  const youtubeQuery = lesson.youtubeQuery || encodeURIComponent(`${lesson.title} tutorial`)
  res.json({
    lesson: {
      id: lesson.id,
      title: lesson.title,
      minutes: lesson.minutes,
      intro: guide.intro,
      points: guide.points,
      guide: { label: guide.label, focus: guide.focus, steps: guide.steps, watchOut: guide.watchOut, questions: guide.questions || [], strategy: guide.strategy || {} },
      code: lesson.code,
      glossary,
      youtubeQuery,
      questions: bank.map((qq) => ({
        id: qq.id,
        text: qq.text,
        options: qq.options,
        difficulty: qq.difficulty,
        style: qq.style || plan.questionStyle,
        brief: qq.brief || '',
        hint: qq.hint || '',
        trap: !!qq.trap,
        challenge: !!qq.challenge,
      })),
    },
    progress: progress ? { done: !!progress.done, bestScore: progress.best_score, attempts: progress.attempts } : null,
    mastery: Math.round(masteryOf(req.user.id, `${req.params.id}:${lesson.id}`) * 100),
    note: note?.body || '',
    plan,
  })
})

app.post('/api/courses/:id/lessons/:lessonId/answer', authMiddleware, (req, res) => {
  const lesson = lessonOf(req.user.id, req.params.id, req.params.lessonId)
  if (!lesson) return res.status(404).json({ error: 'Lesson not found.' })
  /* Grade against the same mode the learner is studying, so the option order always matches. */
  const mode = VALID_CLASSES.has(String(req.body?.mode)) ? String(req.body.mode) : req.user.class_key
  const question = lessonQuestions(lesson, mode).find((x) => x.id === req.body?.questionId)
  if (!question) return res.status(404).json({ error: 'Question not found.' })
  const choice = Number(req.body?.choice)
  const confidence = Math.min(5, Math.max(1, Number(req.body?.confidence) || 3))
  const seconds = Math.max(1, Math.round(Number(req.body?.seconds) || 1))
  const correct = choice === question.answer
  const conf = confidenceScore(confidence, seconds, expectedSeconds(question.difficulty))
  const zone = zoneFor(correct, conf)
  run(
    'INSERT INTO answers (user_id, course_id, lesson_id, question_id, choice, correct, confidence, seconds, zone, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
    req.user.id,
    req.params.id,
    lesson.id,
    question.id,
    choice,
    correct ? 1 : 0,
    confidence,
    seconds,
    zone,
    now()
  )
  const mastery = updateMastery(req.user.id, `${req.params.id}:${lesson.id}`, correct)
  const xp = correct ? 8 : 2
  const levelBefore = one('SELECT level FROM users WHERE id = ?', req.user.id).level
  run('UPDATE users SET xp = xp + ? WHERE id = ?', xp, req.user.id)
  const rewards = rewardState(req.user.id, levelBefore)
  res.json({
    correct,
    correctIndex: question.answer,
    explanation: explanationFor(mode, question, choice),
    zone,
    confidence: Math.round(conf * 100),
    mastery: Math.round(mastery * 100),
    xp,
    user: rewards.user,
    newBadges: rewards.fresh,
    levelUp: rewards.levelUp,
  })
})

app.post('/api/courses/:id/lessons/:lessonId/finish', authMiddleware, (req, res) => {
  const lesson = lessonOf(req.user.id, req.params.id, req.params.lessonId)
  if (!lesson) return res.status(404).json({ error: 'Lesson not found.' })
  /* Score against the question bank of the mode the lesson was studied in. */
  const mode = VALID_CLASSES.has(String(req.body?.mode)) ? String(req.body.mode) : (req.user.class_key || 'discovery')
  const bank = lessonQuestions(lesson, mode)
  const bankIds = new Set(bank.map((q) => q.id))
  /* use the latest answer per question, so a retry replaces the old result */
  const rows = all(
    `SELECT question_id, correct, confidence FROM answers
     WHERE user_id = ? AND lesson_id = ?
       AND id IN (SELECT MAX(id) FROM answers WHERE user_id = ? AND lesson_id = ? GROUP BY question_id)`,
    req.user.id,
    lesson.id,
    req.user.id,
    lesson.id
  ).filter((r) => bankIds.has(r.question_id))
  const total = bank.length || 1
  const score = Math.round((Math.min(total, rows.filter((r) => r.correct).length) / total) * 100)
  const existing = one('SELECT * FROM lesson_progress WHERE user_id = ? AND lesson_id = ?', req.user.id, lesson.id)
  const best = Math.max(score, existing?.best_score || 0)
  const levelBefore = one('SELECT level FROM users WHERE id = ?', req.user.id).level
  run(
    `INSERT INTO lesson_progress (user_id, course_id, lesson_id, done, best_score, attempts, seconds, updated_at)
     VALUES (?,?,?,?,?,?,?,?)
     ON CONFLICT(user_id, lesson_id) DO UPDATE SET
       course_id = excluded.course_id, done = 1, best_score = excluded.best_score,
       attempts = lesson_progress.attempts + 1,
       seconds = lesson_progress.seconds + excluded.seconds, updated_at = excluded.updated_at`,
    req.user.id,
    req.params.id,
    lesson.id,
    1,
    best,
    1,
    Math.max(1, Math.round(Number(req.body?.seconds) || 0)),
    now()
  )
  run('UPDATE users SET xp = xp + ? WHERE id = ?', 10 + (score === 100 ? 10 : 0), req.user.id)
  addEvent(req.user.id, 'lesson', `Completed ${lesson.title}`, `${score}% · ${req.params.id}`, '#7c5cfc')
  const rewards = rewardState(req.user.id, levelBefore)
  res.json({
    score,
    total,
    correct: rows.filter((r) => r.correct).length,
    courseProgress: courseProgress(req.user.id, req.params.id),
    user: rewards.user,
    newBadges: rewards.fresh,
    levelUp: rewards.levelUp,
  })
})

/* ---------- assessments ---------- */
const assessmentConfig = {
  detection: { title: 'Class Detection', minutes: 10, qCount: 10, timer: 'global' },
  confirmation: { title: 'Class Confirmation', minutes: 12, qCount: 8, timer: 'perq' },
  reign: { title: 'Total Reign', minutes: 9, qCount: 6, timer: 'perq' },
  module: { title: 'Module Assessment', minutes: 20, qCount: 8, timer: 'global' },
}

const MAX_ATTEMPTS = 3

app.get('/api/assessments/:kind/status', authMiddleware, (req, res) => {
  const kind = assessmentConfig[req.params.kind] ? req.params.kind : 'detection'
  const used = one('SELECT COUNT(*) AS c FROM attempts WHERE user_id = ? AND kind = ?', req.user.id, kind).c
  res.json({ kind, used, left: Math.max(0, MAX_ATTEMPTS - used), max: MAX_ATTEMPTS })
})

app.post('/api/assessments/:kind/start', authMiddleware, (req, res) => {
  const kind = assessmentConfig[req.params.kind] ? req.params.kind : 'detection'
  const cfg = assessmentConfig[kind]
  const used = one('SELECT COUNT(*) AS c FROM attempts WHERE user_id = ? AND kind = ?', req.user.id, kind).c
  if (used >= MAX_ATTEMPTS) return res.status(403).json({ error: `You have used all ${MAX_ATTEMPTS} attempts for this quiz.` })
  const questions = pickQuestions(kind, cfg.qCount)
  const info = run('INSERT INTO attempts (user_id, kind, title, total, created_at) VALUES (?,?,?,?,?)', req.user.id, kind, cfg.title, questions.length, now())
  const attemptId = Number(info.lastInsertRowid)
  res.json({
    attemptId,
    kind,
    title: cfg.title,
    minutes: cfg.minutes,
    timer: cfg.timer,
    attemptsUsed: used + 1,
    attemptsLeft: Math.max(0, MAX_ATTEMPTS - (used + 1)),
    questions: questions.map((qq) => ({ id: qq.id, text: qq.text, options: qq.options, difficulty: qq.difficulty })),
  })
})

app.post('/api/assessments/:attemptId/answer', authMiddleware, (req, res) => {
  const attempt = one('SELECT * FROM attempts WHERE id = ? AND user_id = ?', Number(req.params.attemptId), req.user.id)
  if (!attempt) return res.status(404).json({ error: 'Attempt not found.' })
  const question = findQuestionById(req.body?.questionId)
  if (!question) return res.status(404).json({ error: 'Question not found.' })
  const choice = Number(req.body?.choice)
  const confidence = Math.min(5, Math.max(1, Number(req.body?.confidence) || 3))
  const seconds = Math.max(1, Math.round(Number(req.body?.seconds) || 1))
  const correct = choice === question.answer
  const conf = confidenceScore(confidence, seconds, expectedSeconds(question.difficulty))
  const zone = zoneFor(correct, conf)
  run('DELETE FROM attempt_items WHERE attempt_id = ? AND question_id = ?', attempt.id, question.id)
  run(
    'INSERT INTO attempt_items (attempt_id, question_id, choice, correct, confidence, seconds, zone) VALUES (?,?,?,?,?,?,?)',
    attempt.id,
    question.id,
    choice,
    correct ? 1 : 0,
    confidence,
    seconds,
    zone
  )
  res.json({ saved: true })
})

const questionIndex = new Map(
  Object.values(tracks)
    .flatMap((t) => t.lessons)
    .flatMap((l) => l.questions)
    .map((q) => [q.id, q])
)

function findQuestionById(id) {
  return questionIndex.get(id) || null
}

app.post('/api/assessments/:attemptId/submit', authMiddleware, (req, res) => {
  const attempt = one('SELECT * FROM attempts WHERE id = ? AND user_id = ?', Number(req.params.attemptId), req.user.id)
  if (!attempt) return res.status(404).json({ error: 'Attempt not found.' })
  const items = all('SELECT * FROM attempt_items WHERE attempt_id = ?', attempt.id)
  if (!items.length) return res.status(400).json({ error: 'Answer at least one question first.' })
  const zones = { mastery: 0, impostor: 0, blindspot: 0, discovery: 0 }
  let correct = 0
  let confSum = 0
  let timeSum = 0
  let expSum = 0
  const rows = items.map((item) => {
    const question = findQuestionById(item.question_id)
    const exp = expectedSeconds(question?.difficulty || 'medium')
    const conf = confidenceScore(item.confidence, item.seconds, exp)
    zones[item.zone] += 1
    correct += item.correct
    confSum += conf
    timeSum += item.seconds
    expSum += exp
    return {
      id: item.question_id,
      text: question?.text || '',
      options: question?.options || [],
      explanation: question ? explanationFor(req.user.class_key || 'discovery', question, item.choice) : '',
      correctIndex: question?.answer ?? null,
      choice: item.choice,
      isCorrect: !!item.correct,
      confidence: Math.round(conf * 100),
      reported: item.confidence,
      seconds: item.seconds,
      expected: exp,
      zone: item.zone,
      difficulty: question?.difficulty || 'medium',
    }
  })
  const answered = items.length
  const total = Math.max(answered, attempt.total || answered)
  const zone = classFromZones(zones)
  const accuracy = Math.round((correct / total) * 100)
  const avgConf = Math.round((confSum / answered) * 100)
  const strikes = Math.min(3, Math.max(0, Number(req.body?.strikes) || 0))
  run(
    'UPDATE attempts SET score = ?, total = ?, confidence = ?, zone = ?, strikes = ? WHERE id = ?',
    correct,
    total,
    avgConf,
    zone,
    strikes,
    attempt.id
  )
  const levelBefore = one('SELECT level FROM users WHERE id = ?', req.user.id).level
  run('UPDATE users SET xp = xp + ?, class_key = ? WHERE id = ?', correct * 12 + 20, zone, req.user.id)
  /* Only a submitted detection exam unlocks the rest of the app. */
  if (attempt.kind === 'detection') run('UPDATE users SET detection_done = 1 WHERE id = ?', req.user.id)
  addEvent(req.user.id, 'quiz', `${attempt.title} submitted`, `${accuracy}% · ${zone} class`, '#8b5cf6')
  const rewards = rewardState(req.user.id, levelBefore)
  res.json({
    attemptId: attempt.id,
    kind: attempt.kind,
    title: attempt.title,
    rows,
    correct,
    total,
    accuracy,
    avgConf,
    avgTime: Math.round(timeSum / answered),
    avgExpected: Math.round(expSum / answered),
    answered,
    zones,
    zone,
    strikes,
    user: rewards.user,
    newBadges: rewards.fresh,
    levelUp: rewards.levelUp,
  })
})

/* ---------- learner data ---------- */
app.get('/api/me/overview', authMiddleware, (req, res) => {
  const user = publicUser(refreshUser(req.user.id))
  const stats = userStats(req.user.id)
  const done = doneLessons(req.user.id)
  const progress = userCourses(req.user.id).map((c) => ({
    id: c.id,
    title: c.title,
    icon: c.icon,
    accent: c.accent,
    progress: progressOf(c.lessons, done),
    lessonCount: c.lessons.length,
  }))
  const activity = all('SELECT * FROM events WHERE user_id = ? ORDER BY id DESC LIMIT 6', req.user.id)
  const attempts = all('SELECT id, kind, title, score, total, confidence, zone, created_at FROM attempts WHERE user_id = ? ORDER BY id DESC LIMIT 10', req.user.id)
  const mastery = all('SELECT skill, value FROM mastery WHERE user_id = ? ORDER BY value ASC LIMIT 8', req.user.id)
  const lessonTitle = (skill) => {
    const [courseId, lessonId] = String(skill).split(':')
    return lessonsForUser(req.user.id, courseId).find((l) => l.id === lessonId)?.title || lessonId || skill
  }
  res.json({
    user,
    stats,
    progress,
    activity,
    attempts,
    mastery: mastery.map((m) => ({ skill: m.skill, title: lessonTitle(m.skill), value: Math.round(m.value * 100) })),
  })
})

app.get('/api/me/analysis', authMiddleware, (req, res) => {
  const uid = req.user.id
  const stats = userStats(uid)
  const zones = { mastery: 0, impostor: 0, blindspot: 0, discovery: 0 }
  all('SELECT zone, COUNT(*) n FROM answers WHERE user_id = ? GROUP BY zone', uid).forEach((r) => (zones[r.zone] += r.n))
  all('SELECT zone, COUNT(*) n FROM attempt_items WHERE attempt_id IN (SELECT id FROM attempts WHERE user_id = ?) GROUP BY zone', uid).forEach(
    (r) => (zones[r.zone] += r.n)
  )
  const pad = (n) => String(n).padStart(2, '0')
  const isoOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
  const today = isoOf(new Date())
  const pretty = (day) => {
    if (day === today) return 'Today'
    const d = new Date(`${day}T00:00:00`)
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  }

  /* Real per-day results only: one entry for each day with activity, never made-up weeks. */
  const ansRows = all('SELECT substr(created_at, 1, 10) day, correct, confidence, seconds, zone, question_id FROM answers WHERE user_id = ?', uid)
  const attRows = all('SELECT substr(created_at, 1, 10) day, score, total, confidence, zone FROM attempts WHERE user_id = ? AND total > 0', uid)
  const dayMap = new Map()
  const dayOf = (day) => {
    if (!dayMap.has(day)) dayMap.set(day, { day, total: 0, correct: 0, confWeight: 0, confSum: 0, seconds: 0, mastery: 0, blindness: 0 })
    return dayMap.get(day)
  }
  ansRows.forEach((r) => {
    const d = dayOf(r.day)
    d.total += 1
    d.correct += r.correct ? 1 : 0
    d.confWeight += 1
    d.confSum += (r.confidence || 3) * 20
    d.seconds += r.seconds || 0
    if (r.zone === 'mastery') d.mastery += 1
    if (r.zone === 'blindspot') d.blindness += 1
  })
  attRows.forEach((r) => {
    const d = dayOf(r.day)
    d.total += r.total || 0
    d.correct += r.score || 0
    d.confWeight += r.total || 0
    d.confSum += (r.confidence || 0) * (r.total || 0)
    d.mastery += r.zone === 'mastery' ? 1 : 0
    d.blindness += r.zone === 'blindspot' ? 1 : 0
  })
  const days = [...dayMap.values()]
    .sort((a, b) => a.day.localeCompare(b.day))
    .map((d) => ({
      day: d.day,
      label: pretty(d.day),
      score: d.total ? Math.round((d.correct / d.total) * 100) : 0,
      confidence: d.confWeight ? Math.round(d.confSum / d.confWeight) : 0,
      answers: d.total,
      correct: d.correct,
      mastery: d.mastery,
      blindness: d.blindness,
      seconds: d.seconds,
    }))

  /* Last 28 days, with a real cell for each day. Empty cells mean no study that day. */
  const counts = new Map()
  days.forEach((d) => counts.set(d.day, d.answers))
  const heat = []
  for (let i = 27; i >= 0; i -= 1) {
    const dt = new Date()
    dt.setDate(dt.getDate() - i)
    const iso = isoOf(dt)
    const n = counts.get(iso) || 0
    heat.push({ day: iso, label: pretty(iso), n, level: n === 0 ? 0 : n < 3 ? 1 : n < 6 ? 2 : n < 10 ? 3 : 4, today: iso === today })
  }
  const activeSet = new Set(days.filter((d) => d.answers > 0).map((d) => d.day))
  let longest = 0
  let run = 0
  for (let i = 27; i >= 0; i -= 1) {
    if (activeSet.has(heat[i].day)) {
      run += 1
      if (run > longest) longest = run
    } else run = 0
  }
  const totalSeconds = days.reduce((s, d) => s + d.seconds, 0)
  const totalAnswers = days.reduce((s, d) => s + d.answers, 0)
  const avgSeconds = totalAnswers ? Math.round(totalSeconds / totalAnswers) : 0

  /* Calibration points: one per real day with answers. */
  const calibration = days.map((d) => ({ day: d.label, conf: d.confidence, acc: d.score }))

  /* Class distribution per quiz from the real attempt items. */
  const quizRows = all(
    `SELECT a.id, a.kind, a.title, a.created_at,
            SUM(CASE WHEN i.zone = 'mastery' THEN 1 ELSE 0 END) mastery,
            SUM(CASE WHEN i.zone = 'impostor' THEN 1 ELSE 0 END) impostor,
            SUM(CASE WHEN i.zone = 'blindspot' THEN 1 ELSE 0 END) blindspot,
            SUM(CASE WHEN i.zone = 'discovery' THEN 1 ELSE 0 END) discovery
     FROM attempts a JOIN attempt_items i ON i.attempt_id = a.id
     WHERE a.user_id = ? GROUP BY a.id ORDER BY a.id DESC LIMIT 8`,
    uid
  ).reverse()
  const quizMix = quizRows.map((r, i) => ({
    quiz: new Date(r.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
    mastery: r.mastery || 0,
    impostor: r.impostor || 0,
    blindspot: r.blindspot || 0,
    discovery: r.discovery || 0,
  }))
  if (!quizMix.length && totalAnswers > 0) {
    quizMix.push({ quiz: 'Lesson answers', mastery: zones.mastery, impostor: zones.impostor, blindspot: zones.blindspot, discovery: zones.discovery })
  }

  /* Response time per difficulty, against the expected time for that difficulty. */
  const buckets = { easy: { s: 0, n: 0 }, medium: { s: 0, n: 0 }, hard: { s: 0, n: 0 } }
  ansRows.forEach((r) => {
    const diff = findQuestionById(r.question_id)?.difficulty || 'medium'
    if (!buckets[diff]) buckets[diff] = { s: 0, n: 0 }
    buckets[diff].s += r.seconds || 0
    buckets[diff].n += 1
  })
  const responseTime = ['easy', 'medium', 'hard']
    .filter((d) => buckets[d].n > 0)
    .map((d) => ({
      type: d[0].toUpperCase() + d.slice(1),
      actual: Math.round(buckets[d].s / buckets[d].n),
      expected: expectedSeconds(d),
    }))

  /* Misconceptions per real day: confident mistakes still open, and mastered answers resolved. */
  const misconceptions = days.map((d) => ({ week: d.label, open: d.blindness, resolved: d.mastery }))

  const byLesson = all(
    `SELECT course_id, lesson_id, ROUND(AVG(correct) * 100) accuracy, ROUND(AVG(confidence) * 20) confidence, ROUND(AVG(seconds)) seconds, COUNT(*) n
     FROM answers WHERE user_id = ? GROUP BY lesson_id ORDER BY accuracy ASC`,
    uid
  ).map((r) => ({
    ...r,
    title: lessonsForUser(uid, r.course_id).find((l) => l.id === r.lesson_id)?.title || r.lesson_id,
    accuracy: r.accuracy || 0,
  }))

  const history = all("SELECT created_at, title, meta FROM events WHERE user_id = ? AND kind = 'quiz' ORDER BY id DESC LIMIT 8", uid).map((e) => ({
    date: e.created_at,
    title: e.title,
    body: e.meta || '',
  }))

  res.json({
    stats,
    zones,
    today,
    days,
    heat,
    activeDays: days.filter((d) => d.answers > 0).length,
    longestStreak: longest,
    avgSeconds,
    calibration,
    quizMix,
    responseTime,
    misconceptions,
    byLesson,
    history,
    attempts: all('SELECT * FROM attempts WHERE user_id = ? ORDER BY id DESC LIMIT 8', uid),
  })
})

app.put('/api/notes', authMiddleware, (req, res) => {
  const { courseId = '', lessonId = '', body = '' } = req.body || {}
  if (!lessonId) return res.status(400).json({ error: 'Lesson is required.' })
  run(
    `INSERT INTO notes (user_id, lesson_id, course_id, body, updated_at) VALUES (?,?,?,?,?)
     ON CONFLICT(user_id, lesson_id) DO UPDATE SET body = excluded.body, updated_at = excluded.updated_at`,
    req.user.id,
    lessonId,
    courseId,
    String(body).slice(0, 4000),
    now()
  )
  res.json({ saved: true, savedAt: now() })
})

app.post('/api/bookmarks/:courseId', authMiddleware, (req, res) => {
  const exists = one('SELECT 1 FROM bookmarks WHERE user_id = ? AND course_id = ?', req.user.id, req.params.courseId)
  if (exists) run('DELETE FROM bookmarks WHERE user_id = ? AND course_id = ?', req.user.id, req.params.courseId)
  else run('INSERT INTO bookmarks (user_id, course_id, created_at) VALUES (?,?,?)', req.user.id, req.params.courseId, now())
  res.json({ bookmarked: !exists })
})

app.patch('/api/me', authMiddleware, (req, res) => {
  const { name, email, goal, timezone } = req.body || {}
  if (name !== undefined && String(name).trim().length < 2) return res.status(400).json({ error: 'Enter your name.' })
  if (email !== undefined) {
    const clean = String(email).trim().toLowerCase()
    if (!emailOk(clean)) return res.status(400).json({ error: 'Enter a valid email address.' })
    const other = one('SELECT id FROM users WHERE email = ? AND id <> ?', clean, req.user.id)
    if (other) return res.status(409).json({ error: 'Another account uses this email.' })
    run('UPDATE users SET email = ? WHERE id = ?', clean, req.user.id)
  }
  if (name !== undefined) run('UPDATE users SET name = ? WHERE id = ?', String(name).trim().slice(0, 60), req.user.id)
  if (goal !== undefined) run('UPDATE users SET goal = ? WHERE id = ?', Number(goal) || 20, req.user.id)
  if (timezone !== undefined) run('UPDATE users SET timezone = ? WHERE id = ?', String(timezone).slice(0, 20), req.user.id)
  res.json({ user: publicUser(refreshUser(req.user.id)) })
})

app.post('/api/me/password', authMiddleware, (req, res) => {
  const { current, next } = req.body || {}
  const user = one('SELECT * FROM users WHERE id = ?', req.user.id)
  if (!verifyPassword(String(current || ''), user.salt, user.pass_hash)) return res.status(400).json({ error: 'Current password is not correct.' })
  if (String(next || '').length < 6) return res.status(400).json({ error: 'Use 6 or more characters.' })
  const { hash, salt } = hashPassword(String(next))
  run('UPDATE users SET pass_hash = ?, salt = ? WHERE id = ?', hash, salt, user.id)
  res.json({ ok: true })
})

app.get('/api/uploads', authMiddleware, (req, res) => {
  res.json({ uploads: all('SELECT * FROM uploads WHERE user_id = ? ORDER BY id DESC', req.user.id) })
})

app.post('/api/uploads', authMiddleware, (req, res) => {
  const filename = String(req.body?.filename || 'upload.pdf').slice(0, 120)
  const kind = String(req.body?.kind || 'pdf')
  const text = String(req.body?.text || '').slice(0, 60000)
  const pages = Math.max(1, Number(req.body?.pages) || 12)
  const info = run(
    'INSERT INTO uploads (user_id, filename, kind, status, pages, course_id, created_at) VALUES (?,?,?,?,?,?,?)',
    req.user.id,
    filename,
    kind,
    'processing',
    pages,
    null,
    now()
  )
  const uploadId = Number(info.lastInsertRowid)
  const user = one('SELECT class_key FROM users WHERE id = ?', req.user.id)
  const lessons = buildCourseLessons(text, uploadId, { classKey: user?.class_key || 'discovery' })
  let courseId = null
  let warning = ''
  if (lessons.length) {
    courseId = `up-${uploadId}`
    const title = String(req.body?.title || filename.replace(/\.[^.]+$/, '')).trim().slice(0, 70) || `Uploaded course ${uploadId}`
    run('INSERT INTO custom_courses (id, user_id, title, payload, created_at) VALUES (?,?,?,?,?)', courseId, req.user.id, title, JSON.stringify(lessons), now())
    run("UPDATE uploads SET status = 'ready', course_id = ? WHERE id = ?", courseId, uploadId)
    addEvent(req.user.id, 'upload', `Built course from ${filename}`, `${lessons.length} lessons · ${lessons.reduce((s, l) => s + l.questions.length, 0)} questions`, '#4f46e5')
  } else {
    run("UPDATE uploads SET status = 'needs text' WHERE id = ?", uploadId)
    warning = 'This file has no readable text. Paste the text of your material and build again.'
  }
  res.json({
    uploads: all('SELECT * FROM uploads WHERE user_id = ? ORDER BY id DESC', req.user.id),
    courseId,
    title: lessons.length ? String(req.body?.title || filename.replace(/\.[^.]+$/, '')).trim().slice(0, 70) : '',
    lessonCount: lessons.length,
    questionCount: lessons.reduce((s, l) => s + l.questions.length, 0),
    plan: classPlan(user?.class_key || 'discovery'),
    warning,
  })
})

/* The algorithm of the learner's class, with the study path of one course. */
app.get('/api/me/algorithm', authMiddleware, (req, res) => {
  const user = publicUser(refreshUser(req.user.id))
  const algorithm = algorithmFor(user.classKey)
  const done = doneLessons(req.user.id)
  const list = userCourses(req.user.id)
  const course = list.find((c) => c.id === (req.query.course || '')) || list[0]
  if (!course) return res.json({ user, plan: classPlan(user.classKey), path: [] })
  const masteryMap = {}
  course.lessons.forEach((l) => {
    masteryMap[l.id] = masteryOf(req.user.id, `${course.id}:${l.id}`)
  })
  res.json({
    user,
    course: { id: course.id, title: course.title },
    plan: classPlan(user.classKey),
    path: buildPath({ algorithm, lessons: course.lessons, mastery: masteryMap, done }),
  })
})

app.post('/api/me/onboarding', authMiddleware, (req, res) => {
  run('UPDATE users SET onboarding_done = 1 WHERE id = ?', req.user.id)
  res.json({ user: publicUser(refreshUser(req.user.id)) })
})

/* ---------- badges and achievements (computed for this user only) ---------- */
const dayText = (iso) => {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

app.get('/api/me/gamification', authMiddleware, (req, res) => {
  const userId = req.user.id
  const before = publicUser(refreshUser(userId))
  /* A page load records the baseline of badges this account already meets. */
  syncBadges(userId, before, before.streak || 0)
  const user = publicUser(refreshUser(userId))
  const streak = user.streak || 0
  const m = metrics(userId)
  const map = earnedMap(userId)
  const overall = withEarned(overallBadges(m, user, streak), map)

  const done = doneLessons(userId)
  const doneSet = new Set(Object.keys(done).filter((id) => done[id].done))
  const scores = {}
  Object.entries(done).forEach(([id, v]) => {
    scores[id] = v.score
  })
  const sets = userCourses(userId).map((c) => courseBadgeSet(c, doneSet, scores))
  const best = {}
  sets.flat().forEach((b) => {
    const seen = best[b.id]
    if (!seen) best[b.id] = b
    else best[b.id] = { ...seen, earned: seen.earned || b.earned, progress: Math.max(seen.progress, b.progress) }
  })
  const course = Object.values(best)

  const icons = { lesson: { icon: 'CheckCircle2', color: '#7c5cfc' }, quiz: { icon: 'Target', color: '#8b5cf6' }, upload: { icon: 'FileUp', color: '#4f46e5' }, badge: { icon: 'Medal', color: '#f59e0b' }, user: { icon: 'Sparkles', color: '#4f46e5' } }
  const timeline = all('SELECT * FROM events WHERE user_id = ? ORDER BY id DESC LIMIT 12', userId).map((e) => ({
    id: e.id,
    date: dayText(e.created_at),
    title: e.title,
    body: e.meta || '',
    icon: (icons[e.kind] || icons.lesson).icon,
    color: e.tone || (icons[e.kind] || icons.lesson).color,
  }))

  const every = [...overall, ...course]
  const tiers = ['bronze', 'silver', 'gold', 'legend'].map((key) => {
    const inTier = every.filter((b) => b.tier === key)
    return { key, earned: inTier.filter((b) => b.earned).length, total: inTier.length }
  })
  const recent = recentUnlocks(userId, 8)
    .map((r) => {
      const found = every.find((b) => b.id === r.id)
      return found ? { ...found, earnedAt: r.earnedAt } : null
    })
    .filter(Boolean)

  res.json({
    user,
    stats: userStats(userId),
    streak,
    overall,
    course,
    tiers,
    recent,
    timeline,
    earned: every.filter((b) => b.earned).length,
    total: every.length,
  })
})

app.get('/api/health', (req, res) => {
  res.json({ ok: true, users: one('SELECT COUNT(*) n FROM users').n })
})

/* ---------- static build ---------- */
const dist = path.join(root, 'dist')
if (fs.existsSync(dist)) {
  app.use(express.static(dist))
  app.get(/^(?!\/api).*/, (req, res) => res.sendFile(path.join(dist, 'index.html')))
}

app.use((err, req, res, next) => {
  console.error(err)
  res.status(500).json({ error: 'Server error. Try again.' })
})

seedDemo()

/* Web search for MT: pulls snippets from the open web so the tutor can answer beyond the uploaded text. */
app.post('/api/search', authMiddleware, async (req, res) => {
  const q = String(req.body?.q || '').trim().slice(0, 200)
  const context = String(req.body?.context || '').trim().slice(0, 80)
  if (!q) return res.json({ results: [] })
  /* A lesson title alone is often vague. Add the course name so Wikipedia finds the right field. */
  const query = context && !q.toLowerCase().includes(context.toLowerCase()) ? `${q} ${context}` : q
  const cacheKey = query.toLowerCase()
  const cached = searchCache.get(cacheKey)
  if (cached && Date.now() - cached.t < 10 * 60 * 1000) return res.json({ results: cached.r, query })
  try {
    /* Wikipedia is free, keyless and reliable: full-text search returns real matches. */
    const os = await fetch(
      `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&srlimit=6&format=json&origin=*`,
      { signal: AbortSignal.timeout(8000), headers: { 'User-Agent': 'MetacognitiveAITutor/1.0 (learning app)' } }
    )
    if (!os.ok) throw new Error(`wikipedia ${os.status}`)
    const data = await os.json()
    const hits = data?.query?.search || []
    const strip = (s) => String(s || '').replace(/<[^>]+>/g, '')
    const results = hits.map((h) => ({
      title: h.title,
      url: `https://en.wikipedia.org/wiki/${encodeURIComponent(String(h.title).replace(/ /g, '_'))}`,
      snippet: strip(h.snippet),
    }))
    /* Add a short, real extract to the top two results so the learner gets an explanation. */
    await Promise.all(
      results.slice(0, 2).map(async (r) => {
        try {
          const sum = await fetch(
            `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(r.title.replace(/ /g, '_'))}`,
            { signal: AbortSignal.timeout(6000), headers: { 'User-Agent': 'MetacognitiveAITutor/1.0 (learning app)' } }
          )
          if (!sum.ok) return
          const sj = await sum.json()
          if (sj.extract) r.extract = sj.extract
        } catch {
          /* extract is optional */
        }
      })
    )
    if (searchCache.size >= 200) searchCache.clear()
    searchCache.set(cacheKey, { t: Date.now(), r: results })
    res.json({ results, query })
  } catch (err) {
    console.error('[search]', err?.message || err)
    res.status(502).json({ error: 'Web search is not reachable right now. Try again in a moment.', results: [] })
  }
})

/* Library search: finds lessons in the learner's courses with the NLP pipeline. */
app.post('/api/library/search', authMiddleware, (req, res) => {
  const q = String(req.body?.q || '').trim().slice(0, 200)
  if (q.length < 2) return res.json({ results: [] })
  const rows = all('SELECT id, title, payload FROM custom_courses WHERE user_id = ? ORDER BY id DESC LIMIT 5', req.user.id)
  const chunks = [...allCourseChunks(), ...uploadedChunks(ownCoursesFromRows(rows))]
  res.json({ results: searchLibrary(q, chunks) })
})

/* MT chat: intent recognition plus retrieval over real course material. No mock replies. */
const chatLimiter = createRateLimiter({ limit: 30, windowMs: 60000 })
app.post('/api/mt/chat', authMiddleware, (req, res) => {
  const { message, courseId, history } = parseChatBody(req.body)
  if (!message) return res.status(400).json({ error: 'Type a question for MT.' })
  if (!chatLimiter(req.user.id)) return res.status(429).json({ error: 'Too many messages. Wait a moment and try again.' })
  const user = one('SELECT class_key FROM users WHERE id = ?', req.user.id)
  const rows = all('SELECT id, title, payload FROM custom_courses WHERE user_id = ? ORDER BY id DESC LIMIT 5', req.user.id)
  const masteryRows = all('SELECT skill, value FROM mastery WHERE user_id = ? ORDER BY value ASC LIMIT 3', req.user.id)
  const result = answerChat({
    message,
    courseId,
    history,
    classKey: user?.class_key,
    ownCourses: ownCoursesFromRows(rows),
    masteryRows,
  })
  if (result.error) return res.status(result.status || 404).json({ error: result.error })
  res.json(result)
})

const shutdown = () => {
  try { db.exec('PRAGMA wal_checkpoint(TRUNCATE)') } catch {}
  try { db.close() } catch {}
  process.exit(0)
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)

app.listen(PORT, '127.0.0.1', () => {
  console.log(`[api] METACOGNITIVE AI TUTOR API on http://127.0.0.1:${PORT}`)
})
