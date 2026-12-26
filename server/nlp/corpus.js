/* Builds the retrieval corpus for MT from real course content.
   Two sources only:
   - built-in curriculum tracks (shared content, same for every learner)
   - the learner's own uploaded courses (passed in by the caller after an ownership check)
   No mock text and no cross-learner data. */
import { tracks, courseTrack, findLesson } from '../content/curriculum.js'
import { chunkText } from './preprocess.js'
import { embed } from './embeddings.js'

const MAX_QUESTIONS_PER_LESSON = 12

/* First entry of a built-in course: its name and the real list of lesson titles. */
function overviewChunk(courseId, track) {
  const titles = (track.lessons || []).map((l) => l.title).filter(Boolean)
  const content = `${track.title}. This course has ${titles.length} lessons: ${titles.join('; ')}.`
  return {
    id: `${courseId}:overview:0`,
    courseId,
    lessonId: '',
    title: track.title,
    courseTitle: track.title,
    owner: 'curriculum',
    overview: true,
    lessonTitles: titles,
    content,
    code: '',
    questions: [],
    vector: embed(`${track.title} ${content}`),
  }
}

function lessonChunks(lesson, { courseId, courseTitle, owner }) {
  const text = [lesson.title, lesson.intro, ...(Array.isArray(lesson.points) ? lesson.points : []), lesson.sourceText || '']
    .filter(Boolean)
    .join('\n\n')
  const pieces = chunkText(text, { maxChars: 800, overlapSentences: 1 })
  const questions = (Array.isArray(lesson.questions) ? lesson.questions : [])
    .slice(0, MAX_QUESTIONS_PER_LESSON)
    .filter((q) => q && q.text && Array.isArray(q.options))
    .map((q) => ({ id: q.id, text: q.text, options: q.options, difficulty: q.difficulty || 'medium' }))
  return pieces.map((piece, i) => {
    const content = piece.content
    return {
      id: `${courseId}:${lesson.id}:${i}`,
      courseId,
      lessonId: lesson.id,
      title: lesson.title || piece.heading || 'Lesson',
      courseTitle: courseTitle || '',
      owner,
      content,
      code: lesson.code || '',
      questions,
      vector: embed(`${lesson.title || ''} ${content}`),
    }
  })
}

/** Chunks for a built-in course id (for example "python" or "dsa"). */
export function curriculumChunks(courseId) {
  const key = courseTrack[courseId] || 'python'
  const track = tracks[key]
  if (!track) return []
  return [
    overviewChunk(courseId, track),
    ...track.lessons.flatMap((lesson) => lessonChunks(lesson, { courseId, courseTitle: track.title, owner: 'curriculum' })),
  ]
}

/** Chunks for every built-in course. Used as a second try when the learner's current
    course has no match, so a real topic from another course still gets an answer. */
export function allCourseChunks() {
  return Object.keys(tracks).flatMap((key) => curriculumChunks(key))
}

/** Chunks for uploaded courses. Each item is { id, title, lessons } and must belong to this learner. */
export function uploadedChunks(courses = []) {
  return courses.flatMap((course) =>
    (Array.isArray(course.lessons) ? course.lessons : []).flatMap((lesson) =>
      lessonChunks(
        {
          ...lesson,
          title: lesson.title || course.title || 'Uploaded lesson',
          intro: lesson.intro || '',
          points: lesson.points || [],
          sourceText: lesson.sourceText || '',
        },
        { courseId: course.id, courseTitle: course.title || 'Uploaded course', owner: 'upload' }
      )
    )
  )
}

/** Finds the real lesson title for a mastery skill key "courseId:lessonId". */
export function lessonTitle(courseId, lessonId, ownCourses = []) {
  const course = ownCourses.find((c) => c.id === courseId)
  const own = course?.lessons?.find((l) => l.id === lessonId)
  if (own?.title) return own.title
  const builtIn = findLesson(courseId, lessonId)
  if (builtIn?.title) return builtIn.title
  /* Unknown skill key: return an empty title so the caller does not show a raw id. */
  return ''
}
