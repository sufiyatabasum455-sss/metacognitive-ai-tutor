/* Builds server/data/library.json from the zips in `data sets/`, `algorithm/` and `features/`.
   Reads real files out of the uploaded archives, keeps a small curated slice, and records provenance. */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'

const root = path.resolve(import.meta.dirname, '../..')
const cache = path.join(root, 'server', '.cache')
const outDir = path.join(root, 'server', 'data')
const out = []

/* A pre-extracted dataset folder avoids a slow unzip on every build. */
const candidates = [process.env.MT_SRC, path.join(os.tmpdir(), 'mtds'), path.join(root, 'server', '.cache', 'src')].filter(Boolean)
const srcRoot = candidates.find((p) => fs.existsSync(path.join(p, 'freeCodeCamp-main'))) || null
console.log('[library] source folder:', srcRoot || 'zip fallback')

function unzip(zipRel, pattern, dest) {
  const zip = path.join(root, zipRel)
  if (!fs.existsSync(zip)) return dest
  fs.mkdirSync(dest, { recursive: true })
  try {
    execFileSync('unzip', ['-o', '-q', zip, pattern, '-d', dest], { stdio: 'ignore' })
  } catch {
    return dest
  }
  return dest
}

function walk(dir, ext, limit = 4000) {
  const files = []
  const stack = [dir]
  while (stack.length && files.length < limit) {
    const cur = stack.pop()
    let entries = []
    try {
      entries = fs.readdirSync(cur, { withFileTypes: true })
    } catch {
      continue
    }
    for (const e of entries) {
      const p = path.join(cur, e.name)
      if (e.isDirectory()) stack.push(p)
      else if (p.endsWith(ext)) files.push(p)
    }
  }
  return files.sort()
}

const id = (s) => crypto.createHash('sha1').update(s).digest('hex').slice(0, 10)
const clean = (s) => s.replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim()

/* --- freeCodeCamp curriculum (markdown lessons) --- */
const fcc = srcRoot
  ? path.join(srcRoot, 'freeCodeCamp-main/curriculum/challenges/english/blocks')
  : unzip('data sets/freeCodeCamp-main.zip', 'freeCodeCamp-main/curriculum/challenges/english/blocks/*/*.md', path.join(cache, 'fcc'))
const fccFiles = walk(fcc, ".md", 20000)
const fccPicks = {
  python: /python/i,
  js: /javascript/i,
  web: /(responsive-web-design|css|html|accessibility)/i,
}
const skipTitle = /^(step \d+|challenge \d+)$/i
for (const [courseId, re] of Object.entries(fccPicks)) {
  const files = fccFiles.filter((f) => re.test(f.replace(fcc, ''))).slice(0, 600)
  let taken = 0
  for (const f of files) {
    if (taken >= 8) break
    const raw = fs.readFileSync(f, 'utf8')
    const title = (raw.match(/^title:\s*(.+)$/m) || [])[1]?.replace(/["']/g, '').trim()
    const body = raw.split(/^---$/m).slice(2).join('---')
    const text = clean(
      body
        .replace(/```[\s\S]*?```/g, '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/[#>*_`]/g, '')
        .replace(/\s+/g, ' ')
    )
    if (!title || skipTitle.test(title) || title.length < 8 || text.length < 160) continue
    out.push({
      id: id('fcc' + f),
      courseId,
      dataset: 'freeCodeCamp curriculum',
      source: 'data sets/freeCodeCamp-main.zip',
      license: 'BSD-3-Clause (freeCodeCamp)',
      kind: 'lesson',
      title: title.slice(0, 90),
      summary: text.slice(0, 240),
      text: text.slice(0, 1200),
    })
    taken += 1
  }
}

/* --- Project CodeNet problem statements --- */
const pcn = srcRoot
  ? path.join(srcRoot, 'Project_CodeNet-main')
  : unzip('data sets/Project_CodeNet-main.zip', 'Project_CodeNet-main/doc/problem_descriptions.tar.gz', path.join(cache, 'pcn'))
const tarPath = fs.existsSync(path.join(pcn, 'doc/problem_descriptions.tar.gz'))
  ? path.join(pcn, 'doc/problem_descriptions.tar.gz')
  : path.join(pcn, 'Project_CodeNet-main/doc/problem_descriptions.tar.gz')
if (fs.existsSync(tarPath)) {
  const dest = srcRoot ? path.join(srcRoot, 'pcn-problems') : path.join(cache, 'pcn-problems')
  fs.mkdirSync(dest, { recursive: true })
  try {
    execFileSync('tar', ['-xzf', tarPath, '-C', dest], { stdio: 'ignore' })
  } catch {
    /* ignore */
  }
  const problems = walk(dest, '.html')
  console.log('[library] codenet problem files:', problems.length)
  let n = 0
  for (const f of problems) {
    if (n >= 8) break
    const raw = fs.readFileSync(f, 'utf8')
    const title = (raw.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || raw.match(/<title>([\s\S]*?)<\/title>/i) || [])[1]
    const text = clean(
      raw
        .replace(/<script[\s\S]*?<\/script>/gi, '')
        .replace(/<style[\s\S]*?<\/style>/gi, '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/g, ' ')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&amp;/g, '&')
        .replace(/\s+/g, ' ')
    )
    const t = title ? clean(title.replace(/<[^>]+>/g, '')) : 'CodeNet problem ' + path.basename(f, '.html')
    if (text.length < 200) continue
    console.log('[library] codenet take', path.basename(f), t)
    out.push({
      id: id('pcn' + f),
      courseId: n % 2 === 0 ? 'dsa' : 'python',
      dataset: 'Project CodeNet',
      source: 'data sets/Project_CodeNet-main.zip',
      license: 'CDLA-Permissive-1.0 (IBM)',
      kind: 'problem',
      title: t.slice(0, 90),
      summary: text.slice(0, 260),
      text: text.slice(0, 1500),
    })
    n += 1
  }
}

/* --- pyKT interaction data: real correctness rates per skill --- */
const pykt = srcRoot
  ? path.join(srcRoot, 'pykt-toolkit-main')
  : unzip('data sets/pykt-toolkit-main.zip', 'pykt-toolkit-main/data/assist2015/*.csv', path.join(cache, 'pykt'))
const csv = walk(pykt, '.csv').find((f) => f.endsWith('train_valid.csv'))
if (csv) {
  const lines = fs.readFileSync(csv, 'utf8').split('\n').slice(1, 4001).filter(Boolean)
  const stats = new Map()
  for (const line of lines) {
    const m = line.match(/"[^"]*"/g)
    if (!m || m.length < 2) continue
    const concepts = m[0].replace(/"/g, '').split(',').map(Number)
    const responses = m[1].replace(/"/g, '').split(',').map(Number)
    concepts.forEach((c, i) => {
      const s = stats.get(c) || { n: 0, ok: 0 }
      s.n += 1
      s.ok += responses[i] ? 1 : 0
      stats.set(c, s)
    })
  }
  const rows = [...stats.entries()]
    .filter(([, s]) => s.n > 20)
    .map(([skill, s]) => ({ skill, n: s.n, rate: Math.round((s.ok / s.n) * 100) }))
    .sort((a, b) => a.rate - b.rate)
  out.push({
    id: id('pykt-assist2015'),
    courseId: 'ml',
    dataset: 'pyKT assist2015',
    source: 'data sets/pykt-toolkit-main.zip',
    license: 'MIT (pyKT toolkit)',
    kind: 'dataset',
    title: 'assist2015 skill correctness rates',
    summary: `${rows.length} skills measured over ${lines.length} real learner rows. Lowest skill: ${rows[0]?.rate ?? 0}%, highest: ${rows[rows.length - 1]?.rate ?? 0}%.`,
    text: rows.slice(0, 20).map((r) => `skill ${r.skill}: ${r.rate}% correct over ${r.n} attempts`).join('\n'),
    stats: { sample: lines.length, skills: rows.length, rows: rows.slice(0, 20) },
  })
}

/* --- Project CodeNet Python800 split: real problem ids used in the benchmark --- */
const pcnCsv = fs.existsSync('/tmp/mtds/Project_CodeNet-main')
  ? '/tmp/mtds/Project_CodeNet-main/model-experiments/gnn-based-experiments/data/Python800/split/random/train.csv'
  : walk(path.join(cache, 'pcn'), '.csv').find((f) => f.includes('Python800') && f.endsWith('train.csv'))
if (pcnCsv) {
  const ids = fs.readFileSync(pcnCsv, 'utf8').split('\n').slice(0, 21).filter(Boolean)
  out.push({
    id: id('codenet-python800'),
    courseId: 'dsa',
    dataset: 'Project CodeNet',
    source: 'data sets/Project_CodeNet-main.zip',
    license: 'CDLA-Permissive-1.0 (IBM)',
    kind: 'dataset',
    title: 'Python800 practice set (sample)',
    summary: 'A sample of the CodeNet Python800 benchmark problem ids. Use them as practice targets after each algorithm lesson.',
    text: ids.join('  ·  '),
  })
}

/* --- OSSU computer science curriculum: real topic roadmap --- */
const ossu = srcRoot
  ? srcRoot
  : unzip('data sets/computer-science-master.zip', 'computer-science-master/README.md', path.join(cache, 'ossu'))
const ossuMd = srcRoot ? path.join(srcRoot, 'computer-science-master/README.md') : path.join(ossu, 'computer-science-master/README.md')
if (fs.existsSync(ossuMd)) {
  const raw = fs.readFileSync(ossuMd, 'utf8')
  const blocks = raw.split(/\n#{2,3}\s+/).slice(1, 9)
  for (const b of blocks) {
    const [title, ...rest] = b.split('\n')
    const text = clean(rest.join('\n').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/[*_`>#]/g, ''))
    if (!title || text.length < 100) continue
    out.push({
      id: id('ossu' + title),
      courseId: 'dsa',
      dataset: 'OSSU computer-science',
      source: 'data sets/computer-science-master.zip',
      license: 'MIT (OSSU)',
      kind: 'syllabus',
      title: clean(title).slice(0, 80),
      summary: text.slice(0, 240),
      text: text.slice(0, 1400),
    })
  }
}

/* --- CodeSearchNet benchmark scores --- */
const csn = srcRoot
  ? path.join(srcRoot, 'CodeSearchNet-master')
  : unzip('data sets/CodeSearchNet-master.zip', 'CodeSearchNet-master/benchmarks/*.json', path.join(cache, 'csn'))
const bench = walk(csn, '.json').slice(0, 3)
if (bench.length) {
  const rows = bench.map((f) => {
    try {
      const j = JSON.parse(fs.readFileSync(f, 'utf8'))
      return `${path.basename(f, '.json')}: ${JSON.stringify(j).slice(0, 110)}`
    } catch {
      return path.basename(f, '.json')
    }
  })
  out.push({
    id: id('csn-bench'),
    courseId: 'genai',
    dataset: 'CodeSearchNet',
    source: 'data sets/CodeSearchNet-master.zip',
    license: 'MIT (CodeSearchNet)',
    kind: 'benchmark',
    title: 'CodeSearchNet benchmark records',
    summary: 'Published benchmark runs for code search models. Reference numbers for retrieval and evaluation lessons.',
    text: rows.join('\n'),
  })
}

/* --- algorithms: BKT + knowledge tracing sources shipped with the app --- */
out.push({
  id: id('alg-bkt'),
  courseId: 'ml',
  dataset: 'pyBKT / pyKT / EduCDM',
  source: 'algorithm/pyBKT-master.zip, algorithm/pykt-toolkit-main.zip, algorithm/EduCDM-main.zip',
  license: 'MIT / Apache-2.0',
  kind: 'algorithm',
  title: 'Bayesian Knowledge Tracing (live)',
  summary:
    'The mastery estimate in this tutor uses the BKT update: p(known) rises on a correct answer and falls on a wrong answer, adjusted by slip, guess and learn rates.',
  text:
    'parameters: pInit 0.35, pLearn 0.18, pSlip 0.08, pGuess 0.22\n' +
    'correct:   p(L|obs) = p(L)(1-slip) / (p(L)(1-slip) + (1-p(L))guess)\n' +
    'incorrect: p(L|obs) = p(L)slip / (p(L)slip + (1-p(L))(1-guess))\n' +
    'after each observation: p(L) = p(L|obs) + (1 - p(L|obs)) * pLearn',
})

/* --- features shipped in `features/` --- */
const featureGroups = [
  ['OCR', 'PaddleOCR', 'features/OCR/PaddleOCR-main.zip', 'Text recognition from uploaded notes and screenshots.'],
  ['OCR', 'docling', 'features/OCR/docling-main.zip', 'Document conversion for PDF and slide uploads.'],
  ['voice', 'whisper', 'features/voice/whisper-main.zip', 'Speech to text for the voice lesson mode.'],
  ['voice', 'pipecat', 'features/voice/pipecat-main.zip', 'Real-time voice pipeline for talking to MT.'],
  ['voice', 'agents', 'features/voice/agents-main.zip', 'Voice agent patterns for the tutor.'],
]
featureGroups.forEach(([group, name, source, summary]) => {
  out.push({
    id: id('feat' + name),
    courseId: null,
    dataset: `feature:${group}`,
    source,
    license: 'MIT / Apache-2.0',
    kind: 'feature',
    title: name,
    summary,
    text: summary,
  })
})

fs.mkdirSync(outDir, { recursive: true })
fs.writeFileSync(
  path.join(outDir, 'library.json'),
  JSON.stringify({ builtAt: new Date().toISOString(), items: out }, null, 2)
)
const perCourse = out.reduce((acc, x) => ((acc[x.courseId || 'shared'] = (acc[x.courseId || 'shared'] || 0) + 1), acc), {})
console.log('library items:', out.length, perCourse)
