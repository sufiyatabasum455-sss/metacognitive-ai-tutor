/* Seeds the shared demo account once. Every other account starts empty. */
import { one, run, now } from './db.js'
import { hashPassword } from './auth.js'
import { lessonsFor } from '../server/content/curriculum.js'
import { PARAMS } from './tracing.js'

let seeded = null

export function seedDemo() {
  if (!seeded) {
    seeded = runSeed().catch((err) => {
      seeded = null
      throw err
    })
  }
  return seeded
}

async function runSeed() {
  const email = 'sufiya@metatutor.ai'
  if (await one('SELECT id FROM users WHERE email = ?', email)) return
  const { hash, salt } = await hashPassword('metatutor')
  const info = await run(
    'INSERT INTO users (name, email, pass_hash, salt, class_key, xp, level, created_at) VALUES (?,?,?,?,?,?,?,?)',
    'Sufiya Tabasum',
    email,
    hash,
    salt,
    'impostor',
    7480,
    13,
    new Date(Date.now() - 1000 * 60 * 60 * 24 * 40).toISOString()
  )
  const userId = Number(info.lastInsertRowid)
  const lessons = lessonsFor('python')
  const daysAgo = (n) => new Date(Date.now() - n * 86400000).toISOString()

  const first = lessons.slice(0, 3)
  for (let li = 0; li < first.length; li += 1) {
    const lesson = first[li]
    const qs = lesson.questions
    for (let qi = 0; qi < qs.length; qi += 1) {
      const q = qs[qi]
      const correct = qi !== 3
      const confidence = qi === 0 ? 3 : qi === 1 ? 4 : 5
      await run(
        'INSERT INTO answers (user_id, course_id, lesson_id, question_id, choice, correct, confidence, seconds, zone, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
        userId,
        'python',
        lesson.id,
        q.id,
        correct ? q.answer : (q.answer + 1) % 4,
        correct ? 1 : 0,
        confidence,
        correct ? 26 + qi * 6 : 70,
        correct ? (confidence >= 4 ? 'mastery' : 'impostor') : 'blindspot',
        daysAgo(12 - li * 3 - qi)
      )
    }
    await run(
      'INSERT INTO lesson_progress (user_id, course_id, lesson_id, done, best_score, attempts, seconds, updated_at) VALUES (?,?,?,?,?,?,?,?)',
      userId,
      'python',
      lesson.id,
      li < 2 ? 1 : 0,
      li < 2 ? 100 : 50,
      1,
      480,
      daysAgo(10 - li)
    )
    await run(
      `INSERT INTO mastery (user_id, skill, value, updated_at) VALUES (?,?,?,?)
       ON CONFLICT(user_id, skill) DO UPDATE SET value = excluded.value`,
      userId,
      `python:${lesson.id}`,
      Math.min(0.92, PARAMS.pInit + 0.18 * (3 - li)),
      now()
    )
  }

  await run(
    'INSERT INTO attempts (user_id, kind, title, score, total, confidence, zone, strikes, created_at) VALUES (?,?,?,?,?,?,?,?,?)',
    userId,
    'detection',
    'Class Detection',
    7,
    8,
    58,
    'impostor',
    0,
    daysAgo(6)
  )
  await run(
    'INSERT INTO attempts (user_id, kind, title, score, total, confidence, zone, strikes, created_at) VALUES (?,?,?,?,?,?,?,?,?)',
    userId,
    'confirmation',
    'Class Confirmation',
    6,
    8,
    52,
    'impostor',
    1,
    daysAgo(5)
  )
  await run(
    'INSERT INTO events (user_id, kind, title, meta, tone, created_at) VALUES (?,?,?,?,?,?)',
    userId,
    'quiz',
    'Class Confirmation submitted',
    '75% · impostor class',
    '#8b5cf6',
    daysAgo(5)
  )
  await run(
    'INSERT INTO events (user_id, kind, title, meta, tone, created_at) VALUES (?,?,?,?,?,?)',
    userId,
    'lesson',
    'Completed Lists and list comprehensions',
    '100% · python',
    '#7c5cfc',
    daysAgo(4)
  )
  await run(
    'INSERT INTO notes (user_id, lesson_id, course_id, body, updated_at) VALUES (?,?,?,?,?)',
    userId,
    'py-lists',
    'python',
    'A comprehension builds a new list. The filter runs before the output expression.',
    daysAgo(4)
  )
}
