/* METACOGNITIVE AI TUTOR — API routes for the deployed Worker.
   Same behaviour as server/index.js, backed by D1 instead of node:sqlite. */
import { one, all, run, now, addEvent, publicUser } from './db.js'
import { hashPassword, verifyPassword, createSession, userFromRequest } from './auth.js'
import { pickQuestions, courseTrack, tracks } from '../server/content/curriculum.js'
import {
  lessonsForUser,
  userCourses,
  metrics,
  overallBadges,
  courseBadges as courseBadgeSet,
  earnedMap,
  withEarned,
  syncBadges,
  recentUnlocks,
} from './badges.js'
import { buildCourseLessons, buildQuestionsForSection } from '../server/content/uploadCourse.js'
import { algorithmFor, buildPath, classPlan } from '../server/algorithms.js'
import { prepareQuestions, studyPlan, explanationFor } from '../server/classStrategies.js'
import { updateMastery, masteryOf, confidenceScore, zoneFor, expectedSeconds, classFromZones, levelFromXp } from './tracing.js'
import { defineTerm, hasDefinition } from '../server/content/glossary.js'
import { parseChatBody, ownCoursesFromRows, answerChat, createRateLimiter } from '../server/nlp/chat.js'
import { allCourseChunks, uploadedChunks } from '../server/nlp/corpus.js'
import { searchLibrary } from '../server/nlp/search.js'

const VALID_CLASSES = new Set(['mastery', 'impostor', 'blindspot', 'discovery'])
const modeOf = (url, user) => {
  const m = String(url.searchParams.get('mode') || url.searchParams.get('class') || '').toLowerCase()
  return VALID_CLASSES.has(m) ? m : (user?.class_key || 'discovery')
}

const searchCache = new Map()

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  })

const fail = (status, error) => json({ error }, status)

/* ---------- data helpers ---------- */

const doneLessons = async (userId) => {
  const rows = await all('SELECT lesson_id, best_score, done FROM lesson_progress WHERE user_id = ?', userId)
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

const courseProgress = async (userId, courseId) =>
  progressOf(await lessonsForUser(userId, courseId), await doneLessons(userId))

const courseBadges = async (userId, courseId) => {
  const done = await doneLessons(userId)
  const scores = {}
  Object.entries(done).forEach(([id, v]) => {
    scores[id] = v.score
  })
  const doneSet = new Set(Object.keys(done).filter((id) => done[id].done))
  return courseBadgeSet({ lessons: await lessonsForUser(userId, courseId) }, doneSet, scores)
}

const STOP_WORDS = new Set(['because', 'between', 'through', 'without', 'another', 'however', 'therefore', 'something', 'different', 'example', 'examples', 'usually', 'learning', 'learners', 'should', 'would', 'could', 'their', 'there', 'these', 'those', 'which', 'while', 'where', 'about', 'above', 'after', 'before', 'being', 'under', 'other', 'every', 'always', 'never', 'often', 'first', 'second', 'called', 'using', 'makes', 'points', 'keeps', 'runs', 'needs', 'gives', 'calls', 'uses', 'stops', 'turns', 'shows', 'starts', 'adds', 'takes', 'puts', 'builds', 'repeats', 'copies', 'means', 'comes', 'changes', 'sends', 'works', 'controls', 'stores', 'raises', 'handles', 'checks', 'gets', 'sets', 'with', 'that', 'when', 'from', 'into', 'each', 'once', 'only', 'same', 'back', 'line', 'many', 'work', 'small', 'case', 'full', 'short', 'need', 'whole', 'wrong', 'than', 'high', 'what', 'must', 'your', 'them', 'then', 'this', 'have', 'does', 'will', 'also', 'just', 'more', 'most', 'some', 'such', 'very', 'well', 'even', 'here', 'both', 'they', 'were', 'been', 'over', 'name', 'value', 'values', 'item', 'items'])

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

const lessonOf = async (userId, courseId, lessonId) =>
  (await lessonsForUser(userId, courseId)).find((l) => l.id === lessonId) || null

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

const courseCard = (c, done) => ({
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

const rewardState = async (userId, levelBefore) => {
  const user = publicUser(await refreshUser(userId))
  const { fresh } = await syncBadges(userId, user, user.streak || 0)
  const after = publicUser(await refreshUser(userId))
  return { fresh, user: after, levelUp: after.level > levelBefore ? after.level : 0 }
}

const userStats = async (userId) => {
  const rows = await all('SELECT correct, confidence, seconds, zone FROM answers WHERE user_id = ?', userId)
  const attempts = await all('SELECT score, total, confidence, zone FROM attempts WHERE user_id = ?', userId)
  const total = rows.length + attempts.reduce((s, a) => s + (a.total || 0), 0)
  const correct = rows.filter((r) => r.correct).length + attempts.reduce((s, a) => s + (a.score || 0), 0)
  const confSum =
    rows.reduce((s, r) => s + r.confidence * 20, 0) +
    attempts.reduce((s, a) => s + (a.confidence || 0) * (a.total || 0), 0)
  const zones = { mastery: 0, impostor: 0, blindspot: 0, discovery: 0 }
  rows.forEach((r) => (zones[r.zone] += 1))
  attempts.forEach((a) => {
    if (a.zone) zones[a.zone] += 0
  })
  const accuracy = total ? Math.round((correct / total) * 100) : 0
  const confidence = total ? Math.round(confSum / total) : 0
  const lessonsDone = (await one('SELECT COUNT(*) n FROM lesson_progress WHERE user_id = ? AND done = 1', userId)).n
  return { total, correct, accuracy, confidence, calibration: Math.abs(accuracy - confidence), zones, lessonsDone, quizzes: attempts.length }
}

const streakOf = async (userId) => {
  const rows = await all(
    `SELECT substr(created_at, 1, 10) d FROM answers WHERE user_id = ?
     UNION SELECT substr(created_at, 1, 10) FROM attempts WHERE user_id = ?
     UNION SELECT substr(created_at, 1, 10) FROM events WHERE user_id = ?`,
    userId,
    userId,
    userId
  )
  const days = new Set(rows.map((r) => r.d))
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

const refreshUser = async (userId) => {
  const u = await one('SELECT * FROM users WHERE id = ?', userId)
  const streak = await streakOf(userId)
  const level = levelFromXp(u.xp)
  if (u.streak !== streak || u.level !== level) {
    await run('UPDATE users SET streak = ?, level = ? WHERE id = ?', streak, level, userId)
    return one('SELECT * FROM users WHERE id = ?', userId)
  }
  return u
}

/* ---------- question lookup ---------- */
const questionIndex = new Map(
  Object.values(tracks)
    .flatMap((t) => t.lessons)
    .flatMap((l) => l.questions)
    .map((q) => [q.id, q])
)
const findQuestionById = (id) => questionIndex.get(id) || null

const assessmentConfig = {
  detection: { title: 'Class Detection', minutes: 10, qCount: 10, timer: 'global' },
  confirmation: { title: 'Class Confirmation', minutes: 12, qCount: 8, timer: 'perq' },
  reign: { title: 'Total Reign', minutes: 9, qCount: 6, timer: 'perq' },
  module: { title: 'Module Assessment', minutes: 20, qCount: 8, timer: 'global' },
}
const MAX_ATTEMPTS = 3
const emailOk = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)

/* ---------- routes ---------- */
const routes = []

const add = (method, pattern, handler, opts = {}) => {
  const keys = []
  const re = new RegExp('^' + pattern.replace(/:([A-Za-z]+)/g, (_, k) => { keys.push(k); return '([^/]+)' }) + '$')
  routes.push({ method, re, keys, handler, auth: opts.auth !== false })
}

/* auth */
add('POST', '/api/auth/signup', async ({ body }) => {
  const name = String(body?.name || '').trim()
  const email = String(body?.email || '').trim().toLowerCase()
  const password = String(body?.password || '')
  if (name.length < 2) return fail(400, 'Enter your name.')
  if (!emailOk(email)) return fail(400, 'Enter a valid email address.')
  if (password.length < 6) return fail(400, 'Use a password of 6 or more characters.')
  if (await one('SELECT id FROM users WHERE email = ?', email)) return fail(409, 'This email already has an account. Sign in instead.')
  const { hash, salt } = await hashPassword(password)
  const info = await run(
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
  await addEvent(userId, 'user', 'Account created', 'Take the detection quiz to find your class.', '#4f46e5')
  const token = await createSession(userId)
  return json({ token, user: publicUser(await refreshUser(userId)), newUser: true })
}, { auth: false })

add('POST', '/api/auth/login', async ({ body }) => {
  const email = String(body?.email || '').trim().toLowerCase()
  const password = String(body?.password || '')
  const user = await one('SELECT * FROM users WHERE email = ?', email)
  if (!user || !(await verifyPassword(password, user.salt, user.pass_hash))) {
    return fail(401, 'Email or password is not correct.')
  }
  const token = await createSession(user.id)
  return json({ token, user: publicUser(await refreshUser(user.id)) })
}, { auth: false })

add('GET', '/api/auth/me', async ({ user }) => json({ user: publicUser(await refreshUser(user.id)) }))

add('POST', '/api/auth/logout', async ({ request, user }) => {
  const header = request.headers.get('authorization') || ''
  const token = header.startsWith('Bearer ') ? header.slice(7) : ''
  await run('DELETE FROM sessions WHERE token = ?', token)
  return json({ ok: true })
})

/* courses */
add('GET', '/api/courses', async ({ user }) => {
  const done = await doneLessons(user.id)
  const list = await userCourses(user.id)
  return json({ courses: list.map((c) => courseCard(c, done)) })
})

add('GET', '/api/courses/:id', async ({ user, params, url }) => {
  const found = (await userCourses(user.id)).find((c) => c.id === params.id)
  if (!found) return fail(404, 'Course not found.')
  const lessons = found.lessons
  const done = await doneLessons(user.id)
  const classKey = modeOf(url, user)
  const plan = classPlan(classKey)
  const algorithm = algorithmFor(classKey)
  const masteryMap = {}
  const masteryPct = {}
  for (const l of lessons) {
    const v = await masteryOf(user.id, `${found.id}:${l.id}`)
    masteryMap[l.id] = v
    masteryPct[l.id] = Math.round(v * 100)
  }
  return json({
    plan,
    path: buildPath({ algorithm, lessons, mastery: masteryMap, done }),
    course: { ...courseCard(found, done), desc: found.desc },
    lessons: lessons.map((l) => ({
      id: l.id,
      title: l.title,
      minutes: l.minutes,
      done: !!done[l.id]?.done,
      bestScore: done[l.id]?.score || 0,
      questions: l.questions.length,
      mastery: masteryPct[l.id],
    })),
    study: studyOf(lessons, classKey, (l) => studyPlan(classKey, l)),
    badges: await courseBadges(user.id, found.id),
    bookmarked: !!(await one('SELECT 1 FROM bookmarks WHERE user_id = ? AND course_id = ?', user.id, found.id)),
  })
})

add('GET', '/api/courses/:id/lessons/:lessonId', async ({ user, params, url }) => {
  const lesson = await lessonOf(user.id, params.id, params.lessonId)
  if (!lesson) return fail(404, 'Lesson not found.')
  const progress = await one('SELECT * FROM lesson_progress WHERE user_id = ? AND lesson_id = ?', user.id, lesson.id)
  const note = await one('SELECT body FROM notes WHERE user_id = ? AND lesson_id = ?', user.id, lesson.id)
  const classKey = modeOf(url, user)
  const plan = classPlan(classKey)
  const bank = lessonQuestions(lesson, classKey)
  const guide = studyPlan(classKey, lesson, bank)
  const glossary = glossaryForClass(classKey, lesson.glossary || glossaryFor(lesson), bank)
  const youtubeQuery = lesson.youtubeQuery || encodeURIComponent(`${lesson.title} tutorial`)
  return json({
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
    mastery: Math.round((await masteryOf(user.id, `${params.id}:${lesson.id}`)) * 100),
    note: note?.body || '',
    plan,
  })
})

add('POST', '/api/courses/:id/lessons/:lessonId/answer', async ({ user, params, body }) => {
  const lesson = await lessonOf(user.id, params.id, params.lessonId)
  if (!lesson) return fail(404, 'Lesson not found.')
  const mode = VALID_CLASSES.has(String(body?.mode)) ? String(body.mode) : user.class_key
  const question = lessonQuestions(lesson, mode).find((x) => x.id === body?.questionId)
  if (!question) return fail(404, 'Question not found.')
  const choice = Number(body?.choice)
  const confidence = Math.min(5, Math.max(1, Number(body?.confidence) || 3))
  const seconds = Math.max(1, Math.round(Number(body?.seconds) || 1))
  const correct = choice === question.answer
  const conf = confidenceScore(confidence, seconds, expectedSeconds(question.difficulty))
  const zone = zoneFor(correct, conf)
  await run(
    'INSERT INTO answers (user_id, course_id, lesson_id, question_id, choice, correct, confidence, seconds, zone, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
    user.id,
    params.id,
    lesson.id,
    question.id,
    choice,
    correct ? 1 : 0,
    confidence,
    seconds,
    zone,
    now()
  )
  const mastery = await updateMastery(user.id, `${params.id}:${lesson.id}`, correct)
  const xp = correct ? 8 : 2
  const levelBefore = (await one('SELECT level FROM users WHERE id = ?', user.id)).level
  await run('UPDATE users SET xp = xp + ? WHERE id = ?', xp, user.id)
  const rewards = await rewardState(user.id, levelBefore)
  return json({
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

add('POST', '/api/courses/:id/lessons/:lessonId/finish', async ({ user, params, body }) => {
  const lesson = await lessonOf(user.id, params.id, params.lessonId)
  if (!lesson) return fail(404, 'Lesson not found.')
  const mode = VALID_CLASSES.has(String(body?.mode)) ? String(body.mode) : (user.class_key || 'discovery')
  const bank = lessonQuestions(lesson, mode)
  const bankIds = new Set(bank.map((q) => q.id))
  const rows = (
    await all(
      `SELECT question_id, correct, confidence FROM answers
       WHERE user_id = ? AND lesson_id = ?
         AND id IN (SELECT MAX(id) FROM answers WHERE user_id = ? AND lesson_id = ? GROUP BY question_id)`,
      user.id,
      lesson.id,
      user.id,
      lesson.id
    )
  ).filter((r) => bankIds.has(r.question_id))
  const total = bank.length || 1
  const score = Math.round((Math.min(total, rows.filter((r) => r.correct).length) / total) * 100)
  const existing = await one('SELECT * FROM lesson_progress WHERE user_id = ? AND lesson_id = ?', user.id, lesson.id)
  const best = Math.max(score, existing?.best_score || 0)
  const levelBefore = (await one('SELECT level FROM users WHERE id = ?', user.id)).level
  await run(
    `INSERT INTO lesson_progress (user_id, course_id, lesson_id, done, best_score, attempts, seconds, updated_at)
     VALUES (?,?,?,?,?,?,?,?)
     ON CONFLICT(user_id, lesson_id) DO UPDATE SET
       course_id = excluded.course_id, done = 1, best_score = excluded.best_score,
       attempts = lesson_progress.attempts + 1,
       seconds = lesson_progress.seconds + excluded.seconds, updated_at = excluded.updated_at`,
    user.id,
    params.id,
    lesson.id,
    1,
    best,
    1,
    Math.max(1, Math.round(Number(body?.seconds) || 0)),
    now()
  )
  await run('UPDATE users SET xp = xp + ? WHERE id = ?', 10 + (score === 100 ? 10 : 0), user.id)
  await addEvent(user.id, 'lesson', `Completed ${lesson.title}`, `${score}% · ${params.id}`, '#7c5cfc')
  const rewards = await rewardState(user.id, levelBefore)
  return json({
    score,
    total,
    correct: rows.filter((r) => r.correct).length,
    courseProgress: await courseProgress(user.id, params.id),
    user: rewards.user,
    newBadges: rewards.fresh,
    levelUp: rewards.levelUp,
  })
})

/* assessments */
add('GET', '/api/assessments/:kind/status', async ({ user, params }) => {
  const kind = assessmentConfig[params.kind] ? params.kind : 'detection'
  const used = (await one('SELECT COUNT(*) AS c FROM attempts WHERE user_id = ? AND kind = ?', user.id, kind)).c
  return json({ kind, used, left: Math.max(0, MAX_ATTEMPTS - used), max: MAX_ATTEMPTS })
})

add('POST', '/api/assessments/:kind/start', async ({ user, params }) => {
  const kind = assessmentConfig[params.kind] ? params.kind : 'detection'
  const cfg = assessmentConfig[kind]
  const used = (await one('SELECT COUNT(*) AS c FROM attempts WHERE user_id = ? AND kind = ?', user.id, kind)).c
  if (used >= MAX_ATTEMPTS) return fail(403, `You have used all ${MAX_ATTEMPTS} attempts for this quiz.`)
  const questions = pickQuestions(kind, cfg.qCount)
  const info = await run('INSERT INTO attempts (user_id, kind, title, total, created_at) VALUES (?,?,?,?,?)', user.id, kind, cfg.title, questions.length, now())
  const attemptId = Number(info.lastInsertRowid)
  return json({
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

add('POST', '/api/assessments/:attemptId/answer', async ({ user, params, body }) => {
  const attempt = await one('SELECT * FROM attempts WHERE id = ? AND user_id = ?', Number(params.attemptId), user.id)
  if (!attempt) return fail(404, 'Attempt not found.')
  const question = findQuestionById(body?.questionId)
  if (!question) return fail(404, 'Question not found.')
  const choice = Number(body?.choice)
  const confidence = Math.min(5, Math.max(1, Number(body?.confidence) || 3))
  const seconds = Math.max(1, Math.round(Number(body?.seconds) || 1))
  const correct = choice === question.answer
  const conf = confidenceScore(confidence, seconds, expectedSeconds(question.difficulty))
  const zone = zoneFor(correct, conf)
  await run('DELETE FROM attempt_items WHERE attempt_id = ? AND question_id = ?', attempt.id, question.id)
  await run(
    'INSERT INTO attempt_items (attempt_id, question_id, choice, correct, confidence, seconds, zone) VALUES (?,?,?,?,?,?,?)',
    attempt.id,
    question.id,
    choice,
    correct ? 1 : 0,
    confidence,
    seconds,
    zone
  )
  return json({ saved: true })
})

add('POST', '/api/assessments/:attemptId/submit', async ({ user, params, body }) => {
  const attempt = await one('SELECT * FROM attempts WHERE id = ? AND user_id = ?', Number(params.attemptId), user.id)
  if (!attempt) return fail(404, 'Attempt not found.')
  const items = await all('SELECT * FROM attempt_items WHERE attempt_id = ?', attempt.id)
  if (!items.length) return fail(400, 'Answer at least one question first.')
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
      explanation: question ? explanationFor(user.class_key || 'discovery', question, item.choice) : '',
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
  const strikes = Math.min(3, Math.max(0, Number(body?.strikes) || 0))
  await run(
    'UPDATE attempts SET score = ?, total = ?, confidence = ?, zone = ?, strikes = ? WHERE id = ?',
    correct,
    total,
    avgConf,
    zone,
    strikes,
    attempt.id
  )
  const levelBefore = (await one('SELECT level FROM users WHERE id = ?', user.id)).level
  await run('UPDATE users SET xp = xp + ?, class_key = ? WHERE id = ?', correct * 12 + 20, zone, user.id)
  if (attempt.kind === 'detection') await run('UPDATE users SET detection_done = 1 WHERE id = ?', user.id)
  await addEvent(user.id, 'quiz', `${attempt.title} submitted`, `${accuracy}% · ${zone} class`, '#8b5cf6')
  const rewards = await rewardState(user.id, levelBefore)
  return json({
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

/* learner data */
add('GET', '/api/me/overview', async ({ user }) => {
  const fresh = publicUser(await refreshUser(user.id))
  const stats = await userStats(user.id)
  const done = await doneLessons(user.id)
  const progress = (await userCourses(user.id)).map((c) => ({
    id: c.id,
    title: c.title,
    icon: c.icon,
    accent: c.accent,
    progress: progressOf(c.lessons, done),
    lessonCount: c.lessons.length,
  }))
  const activity = await all('SELECT * FROM events WHERE user_id = ? ORDER BY id DESC LIMIT 6', user.id)
  const attempts = await all('SELECT id, kind, title, score, total, confidence, zone, created_at FROM attempts WHERE user_id = ? ORDER BY id DESC LIMIT 10', user.id)
  const mastery = await all('SELECT skill, value FROM mastery WHERE user_id = ? ORDER BY value ASC LIMIT 8', user.id)
  const outMastery = []
  for (const m of mastery) {
    const [courseId, lessonId] = String(m.skill).split(':')
    const lesson = (await lessonsForUser(user.id, courseId)).find((l) => l.id === lessonId)
    outMastery.push({ skill: m.skill, title: lesson?.title || lessonId || m.skill, value: Math.round(m.value * 100) })
  }
  return json({ user: fresh, stats, progress, activity, attempts, mastery: outMastery })
})

add('GET', '/api/me/analysis', async ({ user }) => {
  const uid = user.id
  const stats = await userStats(uid)
  const zones = { mastery: 0, impostor: 0, blindspot: 0, discovery: 0 }
  const zoneRows = await all('SELECT zone, COUNT(*) n FROM answers WHERE user_id = ? GROUP BY zone', uid)
  zoneRows.forEach((r) => (zones[r.zone] += r.n))
  const itemZones = await all(
    'SELECT zone, COUNT(*) n FROM attempt_items WHERE attempt_id IN (SELECT id FROM attempts WHERE user_id = ?) GROUP BY zone',
    uid
  )
  itemZones.forEach((r) => (zones[r.zone] += r.n))
  const pad = (n) => String(n).padStart(2, '0')
  const isoOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
  const today = isoOf(new Date())
  const pretty = (day) => {
    if (day === today) return 'Today'
    const d = new Date(`${day}T00:00:00`)
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  }

  const ansRows = await all('SELECT substr(created_at, 1, 10) day, correct, confidence, seconds, zone, question_id FROM answers WHERE user_id = ?', uid)
  const attRows = await all('SELECT substr(created_at, 1, 10) day, score, total, confidence, zone FROM attempts WHERE user_id = ? AND total > 0', uid)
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
  let runLen = 0
  for (let i = 27; i >= 0; i -= 1) {
    if (activeSet.has(heat[i].day)) {
      runLen += 1
      if (runLen > longest) longest = runLen
    } else runLen = 0
  }
  const totalSeconds = days.reduce((s, d) => s + d.seconds, 0)
  const totalAnswers = days.reduce((s, d) => s + d.answers, 0)
  const avgSeconds = totalAnswers ? Math.round(totalSeconds / totalAnswers) : 0
  const calibration = days.map((d) => ({ day: d.label, conf: d.confidence, acc: d.score }))

  const quizRows = (
    await all(
      `SELECT a.id, a.kind, a.title, a.created_at,
              SUM(CASE WHEN i.zone = 'mastery' THEN 1 ELSE 0 END) mastery,
              SUM(CASE WHEN i.zone = 'impostor' THEN 1 ELSE 0 END) impostor,
              SUM(CASE WHEN i.zone = 'blindspot' THEN 1 ELSE 0 END) blindspot,
              SUM(CASE WHEN i.zone = 'discovery' THEN 1 ELSE 0 END) discovery
       FROM attempts a JOIN attempt_items i ON i.attempt_id = a.id
       WHERE a.user_id = ? GROUP BY a.id ORDER BY a.id DESC LIMIT 8`,
      uid
    )
  ).reverse()
  const quizMix = quizRows.map((r) => ({
    quiz: new Date(r.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
    mastery: r.mastery || 0,
    impostor: r.impostor || 0,
    blindspot: r.blindspot || 0,
    discovery: r.discovery || 0,
  }))
  if (!quizMix.length && totalAnswers > 0) {
    quizMix.push({ quiz: 'Lesson answers', mastery: zones.mastery, impostor: zones.impostor, blindspot: zones.blindspot, discovery: zones.discovery })
  }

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

  const misconceptions = days.map((d) => ({ week: d.label, open: d.blindness, resolved: d.mastery }))

  const rawByLesson = await all(
    `SELECT course_id, lesson_id, ROUND(AVG(correct) * 100) accuracy, ROUND(AVG(confidence) * 20) confidence, ROUND(AVG(seconds)) seconds, COUNT(*) n
     FROM answers WHERE user_id = ? GROUP BY lesson_id ORDER BY accuracy ASC`,
    uid
  )
  const byLesson = []
  for (const r of rawByLesson) {
    const lesson = (await lessonsForUser(uid, r.course_id)).find((l) => l.id === r.lesson_id)
    byLesson.push({ ...r, title: lesson?.title || r.lesson_id, accuracy: r.accuracy || 0 })
  }

  const historyRows = await all("SELECT created_at, title, meta FROM events WHERE user_id = ? AND kind = 'quiz' ORDER BY id DESC LIMIT 8", uid)
  const history = historyRows.map((e) => ({ date: e.created_at, title: e.title, body: e.meta || '' }))

  return json({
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
    attempts: await all('SELECT * FROM attempts WHERE user_id = ? ORDER BY id DESC LIMIT 8', uid),
  })
})

add('PUT', '/api/notes', async ({ user, body }) => {
  const { courseId = '', lessonId = '', body: noteBody = '' } = body || {}
  if (!lessonId) return fail(400, 'Lesson is required.')
  await run(
    `INSERT INTO notes (user_id, lesson_id, course_id, body, updated_at) VALUES (?,?,?,?,?)
     ON CONFLICT(user_id, lesson_id) DO UPDATE SET body = excluded.body, updated_at = excluded.updated_at`,
    user.id,
    lessonId,
    courseId,
    String(noteBody).slice(0, 4000),
    now()
  )
  return json({ saved: true, savedAt: now() })
})

add('POST', '/api/bookmarks/:courseId', async ({ user, params }) => {
  const exists = await one('SELECT 1 FROM bookmarks WHERE user_id = ? AND course_id = ?', user.id, params.courseId)
  if (exists) await run('DELETE FROM bookmarks WHERE user_id = ? AND course_id = ?', user.id, params.courseId)
  else await run('INSERT INTO bookmarks (user_id, course_id, created_at) VALUES (?,?,?)', user.id, params.courseId, now())
  return json({ bookmarked: !exists })
})

add('PATCH', '/api/me', async ({ user, body }) => {
  const { name, email, goal, timezone } = body || {}
  if (name !== undefined && String(name).trim().length < 2) return fail(400, 'Enter your name.')
  if (email !== undefined) {
    const clean = String(email).trim().toLowerCase()
    if (!emailOk(clean)) return fail(400, 'Enter a valid email address.')
    const other = await one('SELECT id FROM users WHERE email = ? AND id <> ?', clean, user.id)
    if (other) return fail(409, 'Another account uses this email.')
    await run('UPDATE users SET email = ? WHERE id = ?', clean, user.id)
  }
  if (name !== undefined) await run('UPDATE users SET name = ? WHERE id = ?', String(name).trim().slice(0, 60), user.id)
  if (goal !== undefined) await run('UPDATE users SET goal = ? WHERE id = ?', Number(goal) || 20, user.id)
  if (timezone !== undefined) await run('UPDATE users SET timezone = ? WHERE id = ?', String(timezone).slice(0, 20), user.id)
  return json({ user: publicUser(await refreshUser(user.id)) })
})

add('POST', '/api/me/password', async ({ user, body }) => {
  const { current, next } = body || {}
  const row = await one('SELECT * FROM users WHERE id = ?', user.id)
  if (!(await verifyPassword(String(current || ''), row.salt, row.pass_hash))) return fail(400, 'Current password is not correct.')
  if (String(next || '').length < 6) return fail(400, 'Use 6 or more characters.')
  const { hash, salt } = await hashPassword(String(next))
  await run('UPDATE users SET pass_hash = ?, salt = ? WHERE id = ?', hash, salt, user.id)
  return json({ ok: true })
})

add('GET', '/api/uploads', async ({ user }) => {
  return json({ uploads: await all('SELECT * FROM uploads WHERE user_id = ? ORDER BY id DESC', user.id) })
})

add('POST', '/api/uploads', async ({ user, body }) => {
  const filename = String(body?.filename || 'upload.pdf').slice(0, 120)
  const kind = String(body?.kind || 'pdf')
  const text = String(body?.text || '').slice(0, 60000)
  const pages = Math.max(1, Number(body?.pages) || 12)
  const info = await run(
    'INSERT INTO uploads (user_id, filename, kind, status, pages, course_id, created_at) VALUES (?,?,?,?,?,?,?)',
    user.id,
    filename,
    kind,
    'processing',
    pages,
    null,
    now()
  )
  const uploadId = Number(info.lastInsertRowid)
  const row = await one('SELECT class_key FROM users WHERE id = ?', user.id)
  const classKey = row?.class_key || 'discovery'
  const lessons = buildCourseLessons(text, uploadId, { classKey })
  let courseId = null
  let warning = ''
  let title = ''
  if (lessons.length) {
    courseId = `up-${uploadId}`
    title = String(body?.title || filename.replace(/\.[^.]+$/, '')).trim().slice(0, 70) || `Uploaded course ${uploadId}`
    await run('INSERT INTO custom_courses (id, user_id, title, payload, created_at) VALUES (?,?,?,?,?)', courseId, user.id, title, JSON.stringify(lessons), now())
    await run("UPDATE uploads SET status = 'ready', course_id = ? WHERE id = ?", courseId, uploadId)
    await addEvent(
      user.id,
      'upload',
      `Built course from ${filename}`,
      `${lessons.length} lessons · ${lessons.reduce((s, l) => s + l.questions.length, 0)} questions`,
      '#4f46e5'
    )
  } else {
    await run("UPDATE uploads SET status = 'needs text' WHERE id = ?", uploadId)
    warning = 'This file has no readable text. Paste the text of your material and build again.'
  }
  return json({
    uploads: await all('SELECT * FROM uploads WHERE user_id = ? ORDER BY id DESC', user.id),
    courseId,
    title,
    lessonCount: lessons.length,
    questionCount: lessons.reduce((s, l) => s + l.questions.length, 0),
    plan: classPlan(classKey),
    warning,
  })
})

add('GET', '/api/me/algorithm', async ({ user, url }) => {
  const fresh = publicUser(await refreshUser(user.id))
  const algorithm = algorithmFor(fresh.classKey)
  const done = await doneLessons(user.id)
  const list = await userCourses(user.id)
  const course = list.find((c) => c.id === (url.searchParams.get('course') || '')) || list[0]
  if (!course) return json({ user: fresh, plan: classPlan(fresh.classKey), path: [] })
  const masteryMap = {}
  for (const l of course.lessons) {
    masteryMap[l.id] = await masteryOf(user.id, `${course.id}:${l.id}`)
  }
  return json({
    user: fresh,
    course: { id: course.id, title: course.title },
    plan: classPlan(fresh.classKey),
    path: buildPath({ algorithm, lessons: course.lessons, mastery: masteryMap, done }),
  })
})

add('POST', '/api/me/onboarding', async ({ user }) => {
  await run('UPDATE users SET onboarding_done = 1 WHERE id = ?', user.id)
  return json({ user: publicUser(await refreshUser(user.id)) })
})

/* badges and achievements */
const dayText = (iso) => {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

add('GET', '/api/me/gamification', async ({ user }) => {
  const userId = user.id
  const before = publicUser(await refreshUser(userId))
  await syncBadges(userId, before, before.streak || 0)
  const fresh = publicUser(await refreshUser(userId))
  const streak = fresh.streak || 0
  const m = await metrics(userId)
  const map = await earnedMap(userId)
  const overall = withEarned(overallBadges(m, fresh, streak), map)

  const done = await doneLessons(userId)
  const doneSet = new Set(Object.keys(done).filter((id) => done[id].done))
  const scores = {}
  Object.entries(done).forEach(([id, v]) => {
    scores[id] = v.score
  })
  const sets = (await userCourses(userId)).map((c) => courseBadgeSet(c, doneSet, scores))
  const best = {}
  sets.flat().forEach((b) => {
    const seen = best[b.id]
    if (!seen) best[b.id] = b
    else best[b.id] = { ...seen, earned: seen.earned || b.earned, progress: Math.max(seen.progress, b.progress) }
  })
  const course = Object.values(best)

  const icons = {
    lesson: { icon: 'CheckCircle2', color: '#7c5cfc' },
    quiz: { icon: 'Target', color: '#8b5cf6' },
    upload: { icon: 'FileUp', color: '#4f46e5' },
    badge: { icon: 'Medal', color: '#f59e0b' },
    user: { icon: 'Sparkles', color: '#4f46e5' },
  }
  const timeline = (await all('SELECT * FROM events WHERE user_id = ? ORDER BY id DESC LIMIT 12', userId)).map((e) => ({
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
  const recent = (await recentUnlocks(userId, 8))
    .map((r) => {
      const found = every.find((b) => b.id === r.id)
      return found ? { ...found, earnedAt: r.earnedAt } : null
    })
    .filter(Boolean)

  return json({
    user: fresh,
    stats: await userStats(userId),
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

/* Library search: same NLP pipeline as MT, with this learner's own uploads only. */
add('POST', '/api/library/search', async ({ user, body }) => {
  const q = String(body?.q || '').trim().slice(0, 200)
  if (q.length < 2) return json({ results: [] })
  const rows = await all('SELECT id, title, payload FROM custom_courses WHERE user_id = ? ORDER BY id DESC LIMIT 5', user.id)
  const chunks = [...allCourseChunks(), ...uploadedChunks(ownCoursesFromRows(rows))]
  return json({ results: searchLibrary(q, chunks) })
})

/* MT chat: same NLP pipeline as the Node server, with D1 data. */
const chatLimiter = createRateLimiter({ limit: 30, windowMs: 60000 })
add('POST', '/api/mt/chat', async ({ user, body }) => {
  const { message, courseId, history } = parseChatBody(body)
  if (!message) return fail(400, 'Type a question for MT.')
  if (!chatLimiter(user.id)) return fail(429, 'Too many messages. Wait a moment and try again.')
  const rows = await all('SELECT id, title, payload FROM custom_courses WHERE user_id = ? ORDER BY id DESC LIMIT 5', user.id)
  const masteryRows = await all('SELECT skill, value FROM mastery WHERE user_id = ? ORDER BY value ASC LIMIT 3', user.id)
  const result = answerChat({
    message,
    courseId,
    history,
    classKey: user.class_key,
    ownCourses: ownCoursesFromRows(rows),
    masteryRows,
  })
  if (result.error) return fail(result.status || 404, result.error)
  return json(result)
})

add('GET', '/api/health', async () => {
  const row = await one('SELECT COUNT(*) n FROM users')
  return json({ ok: true, users: row.n })
}, { auth: false })

/* web search for MT / Learn: free Wikipedia search with a short cache. */
add('POST', '/api/search', async ({ body }) => {
  const q = String(body?.q || '').trim().slice(0, 200)
  const context = String(body?.context || '').trim().slice(0, 80)
  if (!q) return json({ results: [] })
  const query = context && !q.toLowerCase().includes(context.toLowerCase()) ? `${q} ${context}` : q
  const cacheKey = query.toLowerCase()
  const cached = searchCache.get(cacheKey)
  if (cached && Date.now() - cached.t < 10 * 60 * 1000) return json({ results: cached.r, query })
  try {
    const os = await fetch(
      `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&srlimit=6&format=json&origin=*`,
      { headers: { 'User-Agent': 'MetacognitiveAITutor/1.0 (learning app)' } }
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
    await Promise.all(
      results.slice(0, 2).map(async (r) => {
        try {
          const sum = await fetch(
            `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(r.title.replace(/ /g, '_'))}`,
            { headers: { 'User-Agent': 'MetacognitiveAITutor/1.0 (learning app)' } }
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
    return json({ results, query })
  } catch (err) {
    console.error('[search]', err?.message || err)
    return json({ error: 'Web search is not reachable right now. Try again in a moment.', results: [] }, 502)
  }
})

/* ---------- request entry ---------- */
export async function handleApi(request, url) {
  const corsHeaders = {
    'Access-Control-Allow-Origin': request.headers.get('origin') || '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, PUT, DELETE, OPTIONS',
  }
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders })

  let body = {}
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    try {
      body = await request.json()
    } catch {
      body = {}
    }
  }

  try {
    for (const r of routes) {
      if (r.method !== request.method) continue
      const m = url.pathname.match(r.re)
      if (!m) continue
      const params = {}
      r.keys.forEach((k, i) => {
        params[k] = decodeURIComponent(m[i + 1] || '')
      })
      let user = null
      if (r.auth) {
        user = await userFromRequest(request)
        if (!user) return withCors(json({ error: 'Please sign in again.' }, 401), corsHeaders)
      }
      const res = await r.handler({ request, url, body, params, user })
      return withCors(res, corsHeaders)
    }
    return withCors(json({ error: 'Not found.' }, 404), corsHeaders)
  } catch (err) {
    console.error('[api]', err?.stack || err)
    return withCors(json({ error: 'Server error. Try again.' }, 500), corsHeaders)
  }
}

const withCors = (res, headers) => {
  for (const [k, v] of Object.entries(headers)) res.headers.set(k, v)
  return res
}
