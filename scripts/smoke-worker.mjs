/* End-to-end API check for the Worker + D1 deploy. Usage: node scripts/smoke-worker.mjs [baseUrl] */
const base = process.argv[2] || 'http://127.0.0.1:8787'
const api = async (path, { method = 'GET', token, body } = {}) => {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  const json = await res.json().catch(() => ({}))
  return { status: res.status, json }
}

let failures = 0
const check = (label, ok, extra = '') => {
  if (!ok) failures += 1
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}${extra ? ` — ${extra}` : ''}`)
}

const html = await fetch(base + '/')
check('GET / serves app', html.status === 200 && (await html.text()).includes('METACOGNITIVE AI TUTOR'), String(html.status))
const spa = await fetch(base + '/dashboard')
check('SPA fallback serves app', spa.status === 200 && (await spa.text()).includes('<div id="root">'), String(spa.status))

const health = await api('/api/health')
check('health', health.status === 200 && health.json.ok === true, JSON.stringify(health.json))

const stamp = Date.now()
const a = await api('/api/auth/signup', { method: 'POST', body: { name: 'User A', email: `a${stamp}@test.io`, password: 'secret123' } })
const b = await api('/api/auth/signup', { method: 'POST', body: { name: 'User B', email: `b${stamp}@test.io`, password: 'secret123' } })
check('signup A and B', a.status === 200 && b.status === 200, `${a.status}/${b.status}`)
check('new account starts locked', a.json.user?.detectionDone === false && a.json.user?.classKey === 'discovery')
const dupe = await api('/api/auth/signup', { method: 'POST', body: { name: 'User A', email: `a${stamp}@test.io`, password: 'secret123' } })
check('duplicate signup blocked', dupe.status === 409, String(dupe.status))

const courseRes = await api('/api/courses/python', { token: a.json.token })
const course = courseRes.json
check('course detail', courseRes.status === 200 && course.lessons.length > 0 && course.study.length > 0 && course.badges.length > 0, `${courseRes.status}`)

const lessonId = course.lessons[0].id
const lesson = (await api(`/api/courses/python/lessons/${lessonId}?mode=impostor`, { token: a.json.token })).json
check('lesson questions hide answers', lesson.lesson.questions.length >= 4 && !('answer' in lesson.lesson.questions[0]), `${lesson.lesson.questions.length}`)
const otherMode = (await api(`/api/courses/python/lessons/${lessonId}?mode=mastery`, { token: a.json.token })).json
check('class modes give different material', otherMode.lesson.guide.label !== lesson.lesson.guide.label, `${lesson.lesson.guide.label} vs ${otherMode.lesson.guide.label}`)

for (const [i, q] of lesson.lesson.questions.entries()) {
  const ans = await api(`/api/courses/python/lessons/${lessonId}/answer`, {
    method: 'POST',
    token: a.json.token,
    body: { questionId: q.id, choice: i % 4, confidence: 4, seconds: 30 + i, mode: 'impostor' },
  })
  if (i === 0) check('answer graded with explanation', ans.status === 200 && typeof ans.json.correct === 'boolean' && !!ans.json.explanation, `zone=${ans.json.zone}`)
}
const fin = await api(`/api/courses/python/lessons/${lessonId}/finish`, { method: 'POST', token: a.json.token, body: { seconds: 400, mode: 'impostor' } })
check('lesson finish saves progress', fin.status === 200 && fin.json.courseProgress > 0, `score=${fin.json.score}`)

const notes = await api('/api/notes', { method: 'PUT', token: a.json.token, body: { courseId: 'python', lessonId, body: 'My note' } })
check('note saved', notes.status === 200 && notes.json.saved === true)
const bm = await api('/api/bookmarks/python', { method: 'POST', token: a.json.token })
check('bookmark toggle', bm.status === 200 && bm.json.bookmarked === true)

const overviewA = (await api('/api/me/overview', { token: a.json.token })).json
const overviewB = (await api('/api/me/overview', { token: b.json.token })).json
const pyA = overviewA.progress.find((c) => c.id === 'python').progress
const pyB = overviewB.progress.find((c) => c.id === 'python').progress
check('account progress stays separate', pyA > 0 && pyB === 0 && overviewA.stats.total > 0 && overviewB.stats.total === 0, `${pyA} vs ${pyB}`)

const start = await api('/api/assessments/detection/start', { method: 'POST', token: a.json.token })
check('detection start', start.status === 200 && start.json.questions.length === 10 && start.json.attemptsLeft === 2, `${start.status}`)
for (const q of start.json.questions) {
  await api(`/api/assessments/${start.json.attemptId}/answer`, { method: 'POST', token: a.json.token, body: { questionId: q.id, choice: 0, confidence: 5, seconds: 20 } })
}
const submit = await api(`/api/assessments/${start.json.attemptId}/submit`, { method: 'POST', token: a.json.token, body: { strikes: 0 } })
check('assessment submit unlocks app', submit.status === 200 && submit.json.rows.length === 10 && submit.json.user.detectionDone === true, `zone=${submit.json.zone} acc=${submit.json.accuracy}`)

const analysis = await api('/api/me/analysis', { token: a.json.token })
check('analysis has real data', analysis.status === 200 && analysis.json.days.length > 0 && analysis.json.heat.length === 28 && analysis.json.quizMix.length > 0)

const gameA = (await api('/api/me/gamification', { token: a.json.token })).json
const gameB = (await api('/api/me/gamification', { token: b.json.token })).json
check('gamification per account', gameA.earned > 0 && gameA.timeline.length > 0 && gameB.timeline.length === 1, `A=${gameA.earned} B=${gameB.earned}`)

const material = [
  'Processes and threads',
  'A process is a running program with its own memory space. A thread is a smaller unit that shares the memory of its process. Context switching between threads is cheaper than between processes.',
  'CPU scheduling',
  'The scheduler decides which ready process runs next. A short time slice keeps the system responsive for interactive work. A long time slice lowers the overhead of switching.',
  'Memory and paging',
  'Paging splits memory into fixed size frames. A page table maps each virtual page to a physical frame. A page fault happens when the frame is not in memory yet.',
].join('\n')
const up = await api('/api/uploads', { method: 'POST', token: b.json.token, body: { filename: 'os-notes.txt', kind: 'txt', text: material } })
check('upload builds course', up.status === 200 && !!up.json.courseId && up.json.lessonCount >= 2 && up.json.questionCount >= 4, `lessons=${up.json.lessonCount} q=${up.json.questionCount}`)
const upCourse = await api(`/api/courses/${up.json.courseId}`, { token: b.json.token })
check('uploaded course opens for owner', upCourse.status === 200 && upCourse.json.lessons.length >= 2, String(upCourse.status))
const foreign = await api(`/api/courses/${up.json.courseId}`, { token: a.json.token })
check('uploaded course closed to other account', foreign.status === 404, String(foreign.status))

const reLogin = await api('/api/auth/login', { method: 'POST', body: { email: `a${stamp}@test.io`, password: 'secret123' } })
check('login keeps data', reLogin.status === 200 && reLogin.json.user.detectionDone === true)
const wrong = await api('/api/auth/login', { method: 'POST', body: { email: `a${stamp}@test.io`, password: 'badpass' } })
check('wrong password rejected', wrong.status === 401, String(wrong.status))
const noAuth = await api('/api/me/overview')
check('no token blocked', noAuth.status === 401, String(noAuth.status))
const badAuth = await api('/api/me/overview', { token: 'not-a-real-token' })
check('fake token blocked', badAuth.status === 401, String(badAuth.status))

const search = await api('/api/search', { method: 'POST', token: a.json.token, body: { q: 'binary search tree', context: 'Data structures' } })
check('web search returns results', search.status === 200 && (search.json.results || []).length > 0, `${(search.json.results || []).length} results`)

const patch = await api('/api/me', { method: 'PATCH', token: a.json.token, body: { name: 'User Alpha', goal: 40 } })
check('profile update', patch.status === 200 && patch.json.user.name === 'User Alpha' && patch.json.user.goal === 40)
const pw = await api('/api/me/password', { method: 'POST', token: a.json.token, body: { current: 'secret123', next: 'secret456' } })
const reLogin2 = await api('/api/auth/login', { method: 'POST', body: { email: `a${stamp}@test.io`, password: 'secret456' } })
check('password change works', pw.status === 200 && reLogin2.status === 200)

const demo = await api('/api/auth/login', { method: 'POST', body: { email: 'sufiya@metatutor.ai', password: 'metatutor' } })
check('demo account login', demo.status === 200, String(demo.status))
const out = await api('/api/auth/logout', { method: 'POST', token: a.json.token })
check('logout', out.status === 200 && out.json.ok === true)

console.log(`\n${failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECK(S) FAILED`} on ${base}`)
process.exit(failures === 0 ? 0 : 1)
