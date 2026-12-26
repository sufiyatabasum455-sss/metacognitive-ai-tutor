/* Request glue shared by the Node server and the Cloudflare Worker.
   Keeps the chat rules identical in both backends: input limits, learner-scoped corpus
   selection, weak-topic loading and a small per-user rate limit. */
import { curriculumChunks, uploadedChunks, lessonTitle, allCourseChunks } from './corpus.js'
import { tutorReply } from './tutor.js'
import { cleanText } from './preprocess.js'

export const MAX_MESSAGE_CHARS = 1000
const MAX_UPLOADED_COURSES = 5

/** Reads a chat request body. Only the expected fields are kept, with size limits. */
export function parseChatBody(body) {
  const message = cleanText(body?.message || '').slice(0, MAX_MESSAGE_CHARS)
  const courseId = String(body?.courseId || '').trim().slice(0, 60)
  const history = (Array.isArray(body?.history) ? body.history : []).slice(-10).map((m) => ({
    from: String(m?.from || 'me').slice(0, 8),
    text: cleanText(m?.text || '').slice(0, 500),
  }))
  return { message, courseId, history }
}

/** Turns custom_courses rows into { id, title, lessons }. Bad payloads are skipped. */
export function ownCoursesFromRows(rows = []) {
  return rows.map((row) => {
    let lessons = []
    try {
      const payload = JSON.parse(row.payload)
      lessons = Array.isArray(payload) ? payload : []
    } catch {
      lessons = []
    }
    return { id: row.id, title: row.title, lessons }
  })
}

/** Picks the chunks this learner may use. Throws code 404 when the course is not theirs. */
export function prepareChat({ courseId = '', ownCourses = [], masteryRows = [] } = {}) {
  const own = ownCourses.slice(0, MAX_UPLOADED_COURSES)
  let chosen = String(courseId || '')

  if (chosen.startsWith('up-') && !own.some((c) => c.id === chosen)) {
    return { error: 'Course not found.', status: 404 }
  }
  if (!chosen) {
    const weakCourse = String(masteryRows[0]?.skill || '').split(':')[0]
    const usable = weakCourse && (!weakCourse.startsWith('up-') || own.some((c) => c.id === weakCourse))
    chosen = usable ? weakCourse : own[0]?.id || 'python'
  }

  const weakTopics = masteryRows
    .slice(0, 3)
    .map((row) => {
      const [cid, lid] = String(row.skill || '').split(':')
      return {
        courseId: cid,
        lessonId: lid,
        title: lessonTitle(cid, lid, own),
        mastery: Math.round((Number(row.value) || 0) * 100),
      }
    })
    .filter((w) => w.title)

  if (chosen.startsWith('up-')) {
    const mine = own.find((c) => c.id === chosen)
    return { courseId: chosen, chunks: uploadedChunks([mine]), weakTopics }
  }
  const others = own.filter((c) => c.id !== chosen)
  return { courseId: chosen, chunks: [...curriculumChunks(chosen), ...uploadedChunks(others)], weakTopics }
}

/** Full chat step: request -> corpus -> tutor reply. */
export function answerChat({ message, courseId, history, classKey, ownCourses = [], masteryRows = [] }) {
  const context = prepareChat({ courseId, ownCourses, masteryRows })
  if (context.error) return context
  const base = {
    message,
    history,
    classKey: classKey || 'discovery',
    weakTopics: context.weakTopics,
    hasRecords: Array.isArray(masteryRows) && masteryRows.length > 0,
    currentCourseId: context.courseId,
  }
  let result = tutorReply({ ...base, chunks: context.chunks })
  if (!result.grounded) {
    /* Second try: ask the same question against every built-in course and the learner's own
       uploads. This finds a real topic that lives in another course, for example recursion
       while the learner is in the Python course. */
    const seen = new Set()
    const wide = [
      ...context.chunks,
      ...allCourseChunks(),
      ...uploadedChunks(ownCourses.slice(0, MAX_UPLOADED_COURSES)),
    ].filter((c) => (seen.has(c.id) ? false : (seen.add(c.id), true)))
    const retry = tutorReply({ ...base, chunks: wide })
    if (retry.grounded) result = retry
  }
  return { ...result, courseId: context.courseId }
}

/** Small in-memory limiter: no more than `limit` calls per `windowMs` for one user. */
export function createRateLimiter({ limit = 30, windowMs = 60000 } = {}) {
  const hits = new Map()
  return function allow(userId, nowMs = Date.now()) {
    if (hits.size > 5000) hits.clear()
    const key = String(userId)
    const list = (hits.get(key) || []).filter((t) => nowMs - t < windowMs)
    if (list.length >= limit) {
      hits.set(key, list)
      return false
    }
    list.push(nowMs)
    hits.set(key, list)
    return true
  }
}
