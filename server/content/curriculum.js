/* Lesson curriculum, question banks and assessment pools.
   Every question is graded on this server, so the browser never receives the answer key.
   Each track has 10 lessons and 100 questions, ordered from basic to advanced. */
import python from './tracks/python.js'
import js from './tracks/js.js'
import dsa from './tracks/dsa.js'
import ml from './tracks/ml.js'
import web from './tracks/web.js'
import genai from './tracks/genai.js'
import linux from './tracks/linux.js'
import english from './tracks/english.js'
import * as extra from './tracks/extra.js'

const track = (title, lessons) => ({ title, lessons })
const withExtra = (key, lessons) => (extra[key] ? [...lessons, extra[key]] : lessons)

export const tracks = {
  python: track('Python', withExtra('python', python)),
  js: track('JavaScript', withExtra('js', js)),
  dsa: track('Data Structures & Algorithms', withExtra('dsa', dsa)),
  ml: track('Machine Learning', withExtra('ml', ml)),
  web: track('Web Development', withExtra('web', web)),
  genai: track('Generative AI & Prompting', withExtra('genai', genai)),
  linux: track('Linux', withExtra('linux', linux)),
  english: track('Business English', withExtra('english', english)),
}

export const courseTrack = {
  python: 'python', js: 'js', ts: 'js', dsa: 'dsa', web: 'web', git: 'web', linux: 'linux',
  docker: 'linux', cloud: 'linux', cyber: 'web', ml: 'ml', genai: 'genai', sysdesign: 'dsa',
  english: 'english', speaking: 'english', email: 'english', interview: 'english', spanish: 'english',
  japanese: 'english', aptitude: 'dsa', logic: 'dsa', finance: 'english', uiux: 'web',
}

export function lessonsFor(courseId) {
  const key = courseTrack[courseId] || 'python'
  return tracks[key].lessons
}

export function findLesson(courseId, lessonId) {
  return lessonsFor(courseId).find((l) => l.id === lessonId) || null
}

const all = Object.values(tracks).flatMap((t) => t.lessons.flatMap((l) => l.questions))

export const questionCount = all.length

export const assessmentPools = {
  detection: () => all.filter((x) => x.difficulty !== 'hard'),
  confirmation: () => all,
  reign: () => all.filter((x) => x.difficulty === 'hard' || x.difficulty === 'medium'),
  module: () => all,
}

export function pickQuestions(kind, count) {
  const pool = (assessmentPools[kind] || assessmentPools.detection)()
  const shuffled = [...pool].sort(() => Math.random() - 0.5)
  const picked = shuffled.slice(0, Math.min(count, shuffled.length))
  return picked.map((item) => {
    const order = item.options.map((_, i) => i).sort(() => Math.random() - 0.5)
    return {
      id: item.id,
      text: item.text,
      difficulty: item.difficulty,
      options: order.map((i) => item.options[i]),
      answer: order.indexOf(item.answer),
      explanation: item.explanation,
    }
  })
}

/* Study material is built from the lesson text itself, so it works without any external source. */
export function studyFor(courseId) {
  return lessonsFor(courseId).map((l) => ({
    id: l.id,
    title: l.title,
    level: l.level,
    minutes: l.minutes,
    intro: l.intro,
    points: l.points,
    code: l.code || '',
    questionCount: l.questions.length,
  }))
}
