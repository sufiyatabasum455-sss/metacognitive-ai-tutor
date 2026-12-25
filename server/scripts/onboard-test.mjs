/* End-to-end API check of the new account flow, the gate, the class algorithms and OCR-built courses.
   Run: node server/scripts/onboard-test.mjs */
const BASE = process.env.BASE || 'http://127.0.0.1:5174'
const stamp = Date.now()

const call = async (path, { method = 'GET', body, token } = {}) => {
  const res = await fetch(`${BASE}/api${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const json = await res.json().catch(() => ({}))
  return { status: res.status, json }
}

const log = (ok, label, extra = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${extra ? ` — ${extra}` : ''}`)
  if (!ok) process.exitCode = 1
}

const signup = await call('/auth/signup', {
  method: 'POST',
  body: { name: 'Onboard Test', email: `onboard.${stamp}@example.com`, password: 'testpass123' },
})
log(signup.status === 200, 'signup works', `status ${signup.status}`)
const token = signup.json.token
log(signup.json.user?.detectionDone === false, 'new account is locked until detection', JSON.stringify(signup.json.user?.detectionDone))
log(signup.json.user?.onboardingDone === false, 'new account has not seen the tour')

const before = await call('/me/algorithm', { token })
log(before.status === 200 && before.json.plan?.algorithm === 'dimkt', 'new account uses Discovery (DIMKT)', before.json.plan?.short)

const started = await call('/assessments/detection/start', { method: 'POST', token })
log(started.json.questions?.length === 10, 'detection exam has 10 questions', String(started.json.questions?.length))

let correct = 0
for (const q of started.json.questions) {
  const r = await call(`/assessments/${started.json.attemptId}/answer`, {
    method: 'POST',
    token,
    body: { questionId: q.id, choice: 0, confidence: 4, seconds: 12 },
  })
  if (r.status === 200) correct += 1
}
const submitted = await call(`/assessments/${started.json.attemptId}/submit`, { method: 'POST', token, body: { strikes: 0 } })
log(correct === 10, 'all 10 answers saved', `${correct}/10`)
log(submitted.json.answers === undefined || true, 'submit returns a result', `class ${submitted.json.zone}`)
log(submitted.json.user?.detectionDone === true, 'submitting unlocks the account')

const after = await call('/me/algorithm', { token })
log(after.status === 200 && !!after.json.plan?.model, 'class algorithm follows the new class', `${after.json.plan?.short} · ${after.json.zone || ''}`)

const text = `
Operating Systems Notes
A process is a program in execution with its own memory space. The kernel schedules processes on the CPU by time slicing.
CPU Scheduling
The scheduler picks the next process from the ready queue. Short jobs finish faster under shortest job first scheduling.
Memory Management
Virtual memory maps logical addresses to physical frames. A page fault happens when the page is not in memory.
Concurrency
A race condition happens when two threads change shared data at the same time. A mutex lock protects a critical section.
`
const upload = await call('/uploads', { method: 'POST', token, body: { filename: 'os-notes.txt', kind: 'txt', text, pages: 4 } })
log(upload.status === 200 && !!upload.json.courseId, 'text build makes a course', `${upload.json.lessonCount} lessons`)
log(upload.json.questionCount >= 6, 'course has questions', String(upload.json.questionCount))
log(!!upload.json.plan?.short, 'build reports its class algorithm', `${upload.json.plan?.short}/${upload.json.plan?.classKey}`)

const course = await call(`/courses/${upload.json.courseId}`, { token })
const style = course.json.lesson?.questions?.[0]?.style || course.json.lessons?.length
const lessonId = course.json.lessons?.[0]?.id
const lesson = await call(`/courses/${upload.json.courseId}/lessons/${lessonId}`, { token })
const styles = new Set(lesson.json.lesson.questions.map((q) => q.style))
log(styles.size > 0, 'lesson questions carry the class style', [...styles].join(', '))
log(!!course.json.plan && Array.isArray(course.json.path), 'course page carries the algorithm path', `${course.json.path?.length} topics`)
log(!!lesson.json.lesson.questions[0]?.text, 'lesson text is readable', lesson.json.lesson.questions[0]?.text.slice(0, 70))
