/* End-to-end API check: two users, separate progress, confidence, assessment. */
const base = 'http://127.0.0.1:5174'
const api = async (path, { method = 'GET', token, body } = {}) => {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  const json = await res.json().catch(() => ({}))
  return { status: res.status, json }
}

const stamp = Date.now()
const a = await api('/api/auth/signup', { method: 'POST', body: { name: 'User A', email: `a${stamp}@test.io`, password: 'secret123' } })
const b = await api('/api/auth/signup', { method: 'POST', body: { name: 'User B', email: `b${stamp}@test.io`, password: 'secret123' } })
console.log('signup A/B:', a.status, b.status, a.json.user?.classKey, a.json.user?.xp)

const course = (await api('/api/courses/python', { token: a.json.token })).json
console.log('course:', course.course.title, 'lessons:', course.lessons.length, 'study:', course.study.length, 'badges:', course.badges.length, 'progress:', course.course.progress)

const lessonId = course.lessons[0].id
const lesson = (await api(`/api/courses/python/lessons/${lessonId}`, { token: a.json.token })).json
console.log('lesson question count:', lesson.lesson.questions.length, 'leaks answer?', 'answer' in lesson.lesson.questions[0])

for (const [i, q] of lesson.lesson.questions.entries()) {
  const ans = await api(`/api/courses/python/lessons/${lessonId}/answer`, {
    method: 'POST',
    token: a.json.token,
    body: { questionId: q.id, choice: i % 4, confidence: 4, seconds: 30 + i },
  })
  console.log(`answer ${i + 1}:`, ans.status, 'correct:', ans.json.correct, 'zone:', ans.json.zone, 'mastery:', ans.json.mastery, 'new badges:', (ans.json.newBadges || []).map((b) => b.id).join(',') || 'none')
}
const fin = await api(`/api/courses/python/lessons/${lessonId}/finish`, { method: 'POST', token: a.json.token, body: { seconds: 400 } })
console.log('finish:', fin.status, fin.json.score, 'courseProgress:', fin.json.courseProgress)

const overviewA = (await api('/api/me/overview', { token: a.json.token })).json
const overviewB = (await api('/api/me/overview', { token: b.json.token })).json
const pyA = overviewA.progress.find((c) => c.id === 'python').progress
const pyB = overviewB.progress.find((c) => c.id === 'python').progress
console.log('progress A vs B:', pyA, pyB, '| A answers:', overviewA.stats.total, '| B answers:', overviewB.stats.total)

const start = await api('/api/assessments/detection/start', { method: 'POST', token: a.json.token })
console.log('assessment start:', start.status, 'questions:', start.json.questions.length)
for (const q of start.json.questions) {
  await api(`/api/assessments/${start.json.attemptId}/answer`, { method: 'POST', token: a.json.token, body: { questionId: q.id, choice: 0, confidence: 5, seconds: 20 } })
}
const submit = await api(`/api/assessments/${start.json.attemptId}/submit`, { method: 'POST', token: a.json.token, body: { strikes: 0 } })
console.log('submit:', submit.status, 'accuracy:', submit.json.accuracy, 'avgConf:', submit.json.avgConf, 'zone:', submit.json.zone, 'rows:', submit.json.rows.length)
console.log('class after quiz:', submit.json.user.classKey, 'xp:', submit.json.user.xp)

const login = await api('/api/auth/login', { method: 'POST', body: { email: `a${stamp}@test.io`, password: 'secret123' } })
const backA = (await api('/api/me/overview', { token: login.json.token })).json
console.log('relogin A progress:', backA.progress.find((c) => c.id === 'python').progress, 'answers:', backA.stats.total)

const gameA = (await api('/api/me/gamification', { token: a.json.token })).json
const gameB = (await api('/api/me/gamification', { token: b.json.token })).json
console.log('badges A:', gameA.earned, '/', gameA.total, 'timeline:', gameA.timeline.length, '| badges B:', gameB.earned, 'timeline:', gameB.timeline.length)
console.log('course badges A:', course.badges.map((b) => `${b.id}:${b.earned}`).join(', '))

const jsCourse = (await api('/api/courses/js', { token: b.json.token })).json
console.log('js study:', jsCourse.study.length, jsCourse.study[0]?.title, '| lessons:', jsCourse.lessons.length)

/* an uploaded course belongs to its owner and opens as its own course */
const material = [
  'Processes and threads',
  'A process is a running program with its own memory space. A thread is a smaller unit that shares the memory of its process. Context switching between threads is cheaper than between processes.',
  'CPU scheduling',
  'The scheduler decides which ready process runs next. A short time slice keeps the system responsive for interactive work. A long time slice lowers the overhead of switching.',
  'Memory and paging',
  'Paging splits memory into fixed size frames. A page table maps each virtual page to a physical frame. A page fault happens when the frame is not in memory yet.',
].join('\n')
const up = await api('/api/uploads', { method: 'POST', token: b.json.token, body: { filename: 'os-notes.txt', kind: 'txt', text: material } })
console.log('upload:', up.status, 'course:', up.json.courseId, 'lessons:', up.json.lessonCount, 'questions:', up.json.questionCount)
const upCourse = await api(`/api/courses/${up.json.courseId}`, { token: b.json.token })
console.log('uploaded course opens:', upCourse.status, upCourse.json.course?.title, 'lessons:', upCourse.json.lessons?.length, 'study:', upCourse.json.study?.length)
const upLesson = upCourse.json.lessons?.[0]
if (upLesson) {
  const detail = await api(`/api/courses/${up.json.courseId}/lessons/${upLesson.id}`, { token: b.json.token })
  console.log('uploaded lesson questions:', detail.json.lesson?.questions?.length, 'leaks answer?', 'answer' in (detail.json.lesson?.questions?.[0] || {}))
}
const foreign = await api(`/api/courses/${up.json.courseId}`, { token: a.json.token })
console.log('other account opens that upload:', foreign.status)

const wrong = await api('/api/auth/login', { method: 'POST', body: { email: `a${stamp}@test.io`, password: 'badpass' } })
console.log('wrong password status:', wrong.status)
const unauth = await api('/api/me/overview')
console.log('no token status:', unauth.status)
