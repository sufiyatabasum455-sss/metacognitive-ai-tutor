/* Badges, achievements and unlock records for the Worker. Computed from one account's rows only. */
import { one, all, run, now, addEvent } from './db.js'
import { lessonsFor } from '../server/content/curriculum.js'
import { courses as catalogCourses } from '../src/data/mock.js'

export const TIERS = {
  bronze: { label: 'Bronze', color: '#c98a4b', order: 1 },
  silver: { label: 'Silver', color: '#b9c6d8', order: 2 },
  gold: { label: 'Gold', color: '#d97706', order: 3 },
  legend: { label: 'Legend', color: '#8b5cf6', order: 4 },
}

export async function lessonsForUser(userId, courseId) {
  const id = String(courseId || '')
  if (id.startsWith('up-')) {
    const row = await one('SELECT payload FROM custom_courses WHERE user_id = ? AND id = ?', userId, id)
    return row ? JSON.parse(row.payload) : []
  }
  return lessonsFor(id)
}

export async function isCustomCourse(userId, courseId) {
  return !!(await one('SELECT 1 FROM custom_courses WHERE user_id = ? AND id = ?', userId, String(courseId)))
}

export async function userCourses(userId) {
  const rows = await all('SELECT id, title, payload, created_at FROM custom_courses WHERE user_id = ? ORDER BY id DESC', userId)
  const custom = rows.map((r) => ({
    id: r.id,
    title: r.title,
    desc: 'Built from your own uploaded material.',
    category: 'Uploaded',
    level: 'Your material',
    modules: JSON.parse(r.payload).length,
    rating: '—',
    learners: 'you',
    accent: '#4f46e5',
    icon: 'FileUp',
    iconName: 'FileUp',
    track: 'your material',
    custom: true,
    lessons: JSON.parse(r.payload),
  }))
  const catalog = catalogCourses.map((c) => ({ ...c, lessons: lessonsFor(c.id) }))
  return [...custom, ...catalog]
}

export function progressOf(course, doneIds) {
  const lessons = course.lessons || []
  if (!lessons.length) return 0
  const finished = lessons.filter((l) => doneIds.has(l.id)).length
  return Math.round((finished / lessons.length) * 100)
}

export async function metrics(userId) {
  const answers = await all('SELECT correct, confidence, seconds, zone, created_at FROM answers WHERE user_id = ?', userId)
  const attempts = await all('SELECT kind, score, total, confidence, created_at FROM attempts WHERE user_id = ?', userId)
  const doneRows = await all('SELECT lesson_id, best_score, attempts FROM lesson_progress WHERE user_id = ? AND done = 1', userId)
  const doneIds = new Set(doneRows.map((r) => r.lesson_id))
  const total = answers.length + attempts.reduce((s, a) => s + (a.total || 0), 0)
  const correct = answers.filter((a) => a.correct).length + attempts.reduce((s, a) => s + (a.score || 0), 0)
  const confSum =
    answers.reduce((s, a) => s + a.confidence * 20, 0) +
    attempts.reduce((s, a) => s + (a.confidence || 0) * (a.total || 0), 0)
  const accuracy = total ? Math.round((correct / total) * 100) : 0
  const confidence = total ? Math.round(confSum / total) : 0

  const courses = await userCourses(userId)
  const perCourse = courses.map((c) => ({
    id: c.id,
    title: c.title,
    category: c.category,
    pct: progressOf(c, doneIds),
    done: (c.lessons || []).filter((l) => doneIds.has(l.id)).length,
  }))
  const categories = new Set(perCourse.filter((c) => c.done > 0).map((c) => c.category))

  const fixed = (
    await one(
      `SELECT COUNT(*) n FROM answers a WHERE a.user_id = ? AND a.correct = 1
       AND EXISTS (SELECT 1 FROM answers b WHERE b.user_id = a.user_id AND b.question_id = a.question_id AND b.correct = 0 AND b.id < a.id)`,
      userId
    )
  ).n
  const reign = (
    await one(
      "SELECT COUNT(*) n FROM attempts WHERE user_id = ? AND kind = 'reign' AND total > 0 AND CAST(score AS REAL) / total >= 0.6",
      userId
    )
  ).n
  const uploads = (await one('SELECT COUNT(*) n FROM uploads WHERE user_id = ?', userId)).n
  const notes = (await one('SELECT COUNT(*) n FROM notes WHERE user_id = ? AND length(trim(body)) > 0', userId)).n
  const fast = (
    await one('SELECT COUNT(*) n FROM answers WHERE user_id = ? AND correct = 1 AND seconds <= 12', userId)
  ).n
  const night = (
    await one("SELECT COUNT(*) n FROM answers WHERE user_id = ? AND CAST(substr(created_at, 12, 2) AS INTEGER) >= 21", userId)
  ).n
  const early = (
    await one('SELECT COUNT(*) n FROM answers WHERE user_id = ? AND CAST(substr(created_at, 12, 2) AS INTEGER) < 7', userId)
  ).n
  const retries = (await one('SELECT COUNT(*) n FROM lesson_progress WHERE user_id = ? AND attempts >= 2', userId)).n
  const bestLesson = Math.max(0, ...doneRows.map((r) => r.best_score || 0))

  return {
    answers: answers.length,
    total,
    correct,
    accuracy,
    confidence,
    calibration: Math.abs(accuracy - confidence),
    quizzes: attempts.length,
    reign,
    lessonsDone: doneIds.size,
    bestLesson,
    fixed,
    fast,
    night,
    early,
    notes,
    uploads,
    retries,
    categories: [...categories],
    coursesDone: perCourse.filter((c) => c.pct >= 100).length,
    coursesQuarter: perCourse.filter((c) => c.pct >= 25).length,
    coursesStarted: perCourse.filter((c) => c.pct > 0).length,
    maxCourseDone: Math.max(0, ...perCourse.map((c) => c.done)),
    perCourse,
  }
}

const pct = (value, target) => Math.max(0, Math.min(100, Math.round((value / target) * 100)))
const badge = (id, name, desc, icon, tier, xp, earned, progress) => ({
  id, name, desc, icon, tier, xp, color: TIERS[tier].color, earned, progress: earned ? 100 : progress,
})

export function overallBadges(m, user, streak) {
  return [
    badge('first-spark', 'First Spark', 'Answer your first question', 'Sparkles', 'bronze', 50, m.answers > 0, pct(m.answers, 1)),
    badge('first-lesson', 'First Lesson', 'Finish one lesson', 'Flag', 'bronze', 80, m.lessonsDone >= 1, pct(m.lessonsDone, 1)),
    badge('five-lessons', 'High Five', 'Finish five lessons', 'BookOpenCheck', 'silver', 150, m.lessonsDone >= 5, pct(m.lessonsDone, 5)),
    badge('twenty-lessons', 'Collector', 'Finish twenty lessons', 'Library', 'gold', 400, m.lessonsDone >= 20, pct(m.lessonsDone, 20)),
    badge('fifty-lessons', 'Scholar', 'Finish fifty lessons', 'Layers', 'legend', 900, m.lessonsDone >= 50, pct(m.lessonsDone, 50)),
    badge('hundred-answers', 'Century', 'Answer 100 questions', 'Target', 'silver', 200, m.total >= 100, pct(m.total, 100)),
    badge('five-hundred-answers', 'Deep Thinker', 'Answer 500 questions', 'Brain', 'gold', 500, m.total >= 500, pct(m.total, 500)),
    badge('on-fire', 'On Fire', 'Keep a 7-day streak', 'Flame', 'silver', 150, streak >= 7, pct(streak, 7)),
    badge('unstoppable', 'Unstoppable', 'Reach a 30-day streak', 'Rocket', 'legend', 600, streak >= 30, pct(streak, 30)),
    badge('night-owl', 'Night Owl', 'Answer a question after 9 PM', 'Moon', 'bronze', 60, m.night > 0, pct(m.night, 1)),
    badge('early-bird', 'Early Bird', 'Answer a question before 7 AM', 'Sunrise', 'bronze', 60, m.early > 0, pct(m.early, 1)),
    badge('speed-demon', 'Speed Demon', '10 correct answers in 12 seconds or less', 'Zap', 'silver', 200, m.fast >= 10, pct(m.fast, 10)),
    badge('myth-buster', 'Myth Buster', 'Fix 10 answers you got wrong before', 'Bug', 'silver', 220, m.fixed >= 10, pct(m.fixed, 10)),
    badge('second-wind', 'Second Wind', 'Retry a lesson to improve it', 'Repeat2', 'bronze', 90, m.retries >= 1, pct(m.retries, 1)),
    badge('perfectionist', 'Perfectionist', 'Score 100% on a lesson', 'Star', 'gold', 250, m.bestLesson === 100, pct(m.bestLesson, 100)),
    badge('polyglot', 'Polyglot', 'Study in 3 categories', 'Globe', 'silver', 180, m.categories.length >= 3, pct(m.categories.length, 3)),
    badge('all-rounder', 'All Rounder', 'Study in 5 categories', 'Compass', 'gold', 400, m.categories.length >= 5, pct(m.categories.length, 5)),
    badge('deep-diver', 'Deep Diver', 'Reach 25% in three courses', 'Crosshair', 'silver', 200, m.coursesQuarter >= 3, pct(m.coursesQuarter, 3)),
    badge('chapter-champion', 'Chapter Champion', 'Finish 10 lessons of one course', 'Award', 'gold', 350, m.maxCourseDone >= 10, pct(m.maxCourseDone, 10)),
    badge('module-conqueror', 'Module Conqueror', 'Finish every lesson of one course', 'Trophy', 'gold', 400, m.coursesDone > 0, pct(m.coursesDone, 1)),
    badge('clean-player', 'Clean Player', 'Finish 20 assessments', 'ShieldCheck', 'silver', 250, m.quizzes >= 20, pct(m.quizzes, 20)),
    badge('total-reign', 'Total Reign', 'Pass the Total Reign quiz', 'Crown', 'legend', 700, m.reign > 0, pct(m.reign, 1)),
    badge('level-10', 'Level 10', 'Reach level 10', 'TrendingUp', 'silver', 200, (user.level || 1) >= 10, pct(user.level || 1, 10)),
    badge('level-20', 'Level 20', 'Reach level 20', 'Gem', 'legend', 700, (user.level || 1) >= 20, pct(user.level || 1, 20)),
    badge('creator', 'Creator', 'Upload your own course material', 'FileUp', 'silver', 200, m.uploads > 0, pct(m.uploads, 1)),
    badge('note-taker', 'Note Taker', 'Write notes on five lessons', 'StickyNote', 'bronze', 90, m.notes >= 5, pct(m.notes, 5)),
    badge('guardian', 'Guardian', 'Reach the Mastery class', 'Unlock', 'gold', 400, user.class_key === 'mastery' || user.classKey === 'mastery', user.class_key === 'mastery' || user.classKey === 'mastery' ? 100 : 25),
    badge('explorers-lantern', "Explorer's Lantern", 'Move up from the Discovery class', 'Lamp', 'bronze', 120, (user.class_key || user.classKey || 'discovery') !== 'discovery', (user.class_key || user.classKey || 'discovery') !== 'discovery' ? 100 : 0),
    badge('sharpshooter', 'Sharpshooter', 'Hold 90% accuracy after 50 answers', 'Sword', 'gold', 450, m.total >= 50 && m.accuracy >= 90, pct(m.accuracy, 90)),
    badge('know-thyself', 'Know Thyself', 'Keep confidence within 10 points of accuracy', 'Gauge', 'legend', 800, m.total >= 50 && m.calibration <= 10, m.total >= 50 ? pct(100 - m.calibration, 90) : pct(m.total, 50)),
  ]
}

export function courseBadges(course, doneIds, bestScores) {
  const lessons = course.lessons || []
  const finished = lessons.filter((l) => doneIds.has(l.id)).length
  const pctDone = lessons.length ? Math.round((finished / lessons.length) * 100) : 0
  const perfect = lessons.some((l) => (bestScores[l.id] || 0) === 100)
  return [
    { id: 'first-step', name: 'First Step', desc: 'Finish one lesson in this course', icon: 'Flag', color: '#4f46e5', tier: 'bronze', xp: 50, earned: finished >= 1, progress: finished >= 1 ? 100 : 0 },
    { id: 'quarter', name: 'Quarter Mark', desc: 'Finish 25% of this course', icon: 'Route', color: '#3b82f6', tier: 'bronze', xp: 80, earned: pctDone >= 25, progress: pct(pctDone, 25) },
    { id: 'half-way', name: 'Half Way', desc: 'Finish half of the lessons', icon: 'Compass', color: '#6366f1', tier: 'silver', xp: 120, earned: pctDone >= 50, progress: pct(pctDone, 50) },
    { id: 'final-stretch', name: 'Final Stretch', desc: 'Finish 75% of this course', icon: 'TrendingUp', color: '#7c5cfc', tier: 'silver', xp: 180, earned: pctDone >= 75, progress: pct(pctDone, 75) },
    { id: 'course-complete', name: 'Course Complete', desc: 'Finish every lesson here', icon: 'Trophy', color: '#d97706', tier: 'gold', xp: 400, earned: pctDone >= 100, progress: pctDone },
    { id: 'sharp-shooter', name: 'Sharp Shooter', desc: 'Score 100% on a lesson here', icon: 'Star', color: '#16a34a', tier: 'gold', xp: 200, earned: perfect, progress: perfect ? 100 : 0 },
  ]
}

export async function earnedMap(userId) {
  const rows = await all('SELECT badge_id, created_at FROM earned_badges WHERE user_id = ?', userId)
  return new Map(rows.map((r) => [r.badge_id, r.created_at]))
}

export function withEarned(list, map) {
  return list.map((b) => ({
    ...b,
    earned: map.has(b.id) || b.earned,
    earnedAt: map.get(b.id) || null,
    tierLabel: TIERS[b.tier]?.label || 'Bronze',
  }))
}

/* Records every badge that is now earned. New rewards are paid once, and an event is written. */
export async function syncBadges(userId, user, streak) {
  const m = await metrics(userId)
  const map = await earnedMap(userId)
  const list = overallBadges(m, user, streak)
  const fresh = []
  for (const b of list) {
    if (!b.earned || map.has(b.id)) continue
    await run('INSERT OR IGNORE INTO earned_badges (user_id, badge_id, created_at) VALUES (?,?,?)', userId, b.id, now())
    await run('UPDATE users SET xp = xp + ? WHERE id = ?', b.xp, userId)
    await addEvent(userId, 'badge', `Badge unlocked · ${b.name}`, `${TIERS[b.tier]?.label || 'Bronze'} · +${b.xp} XP`, b.color)
    fresh.push({ ...b, tierLabel: TIERS[b.tier]?.label || 'Bronze', earnedAt: now() })
  }
  return { fresh, metrics: m }
}

export async function recentUnlocks(userId, limit = 8) {
  const rows = await all('SELECT badge_id, created_at FROM earned_badges WHERE user_id = ? ORDER BY created_at DESC LIMIT ?', userId, limit)
  return rows.map((r) => ({ id: r.badge_id, earnedAt: r.created_at }))
}
