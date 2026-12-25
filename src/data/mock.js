/* Static UI demo data for METACOGNITIVE AI TUTOR. */

export const classes = {
  mastery: {
    key: 'mastery',
    name: 'Mastery',
    color: '#7c5cfc',
    tagline: 'You know it. And you know that you know it.',
    description:
      'Your answers are correct and your confidence matches. You are ready to compress the basics and move straight into depth, edge cases and real architecture.',
    approach: 'ASCEND',
    approachTag: 'Compress & extend',
    stats: { accuracy: 92, confidence: 88, time: '0.71×', streak: 12 },
  },
  impostor: {
    key: 'impostor',
    name: 'Impostor',
    color: '#3b82f6',
    tagline: 'You are right far more often than you believe.',
    description:
      'Your answers are correct, but you answer slowly and second-guess. We will show you the evidence of your own competence until your confidence catches up.',
    approach: 'ANCHOR',
    approachTag: 'Proof of competence',
    stats: { accuracy: 84, confidence: 46, time: '1.42×', streak: 5 },
  },
  blindspot: {
    key: 'blindspot',
    name: 'Blind Spot',
    color: '#f97316',
    tagline: 'Confident — and confidently wrong in places.',
    description:
      'Some wrong answers came fast and sure. That is a misconception, not a gap. We will name it, break it, and rebuild the correct model.',
    approach: 'PRISM',
    approachTag: 'Confront & rebuild',
    stats: { accuracy: 61, confidence: 82, time: '0.83×', streak: 8 },
  },
  discovery: {
    key: 'discovery',
    name: 'Discovery',
    color: '#22c55e',
    tagline: 'Still exploring. The foundations come first.',
    description:
      'Your answers are slower and less certain — you are mapping new ground. We will start from the root prerequisites with analogies, small steps and visual models.',
    approach: 'LANTERN',
    approachTag: 'Illuminate from the ground up',
    stats: { accuracy: 54, confidence: 38, time: '1.61×', streak: 3 },
  },
}

export const classList = Object.values(classes)

export const categories = [
  { key: 'all', label: 'All topics' },
  { key: 'programming', label: 'Programming' },
  { key: 'technical', label: 'Technical Skills' },
  { key: 'communication', label: 'Communication' },
  { key: 'languages', label: 'Languages' },
  { key: 'essentials', label: 'Modern Essentials' },
]

export const courses = [
  { id: 'python', title: 'Python', category: 'programming', icon: 'Code2', level: 'Beginner → Expert', modules: 12, progress: 68, accent: '#4f46e5', desc: 'From syntax to metaprogramming, async and performance internals.', learners: '24.8k', rating: 4.9 },
  { id: 'js', title: 'JavaScript', category: 'programming', icon: 'Braces', level: 'Beginner → Expert', modules: 14, progress: 42, accent: '#eab308', desc: 'The language of the web: closures, event loop, async patterns.', learners: '31.2k', rating: 4.8 },
  { id: 'ts', title: 'TypeScript', category: 'programming', icon: 'FileCode2', level: 'Intermediate', modules: 9, progress: 22, accent: '#2563eb', desc: 'Type systems, generics and safe large-scale refactors.', learners: '12.4k', rating: 4.9 },
  { id: 'dsa', title: 'Data Structures & Algorithms', category: 'technical', icon: 'Network', level: 'All levels', modules: 18, progress: 35, accent: '#8b5cf6', desc: 'Patterns, complexity and the interview-standard toolkit.', learners: '43.1k', rating: 4.9 },
  { id: 'web', title: 'Web Development', category: 'technical', icon: 'Globe', level: 'Beginner → Pro', modules: 11, progress: 0, accent: '#16a34a', desc: 'HTML, CSS and React — build and ship real interfaces.', learners: '28.9k', rating: 4.7 },
  { id: 'git', title: 'Git & GitHub', category: 'technical', icon: 'GitBranch', level: 'Beginner', modules: 6, progress: 80, accent: '#f97316', desc: 'Branches, rebases, PR reviews and clean history.', learners: '19.6k', rating: 4.8 },
  { id: 'linux', title: 'Linux', category: 'technical', icon: 'Terminal', level: 'Beginner', modules: 8, progress: 0, accent: '#64748b', desc: 'Shell, permissions, processes and the systems mindset.', learners: '15.2k', rating: 4.6 },
  { id: 'docker', title: 'Docker & Kubernetes', category: 'technical', icon: 'Boxes', level: 'Intermediate', modules: 10, progress: 0, accent: '#2563eb', desc: 'Images, volumes, deployments and cluster operations.', learners: '9.8k', rating: 4.7 },
  { id: 'cloud', title: 'Cloud Fundamentals', category: 'technical', icon: 'Cloud', level: 'Beginner', modules: 9, progress: 0, accent: '#0ea5e9', desc: 'AWS and Azure basics: compute, storage, IAM, cost.', learners: '14.1k', rating: 4.6 },
  { id: 'cyber', title: 'Cybersecurity', category: 'technical', icon: 'ShieldCheck', level: 'Intermediate', modules: 12, progress: 0, accent: '#f97316', desc: 'Threat models, web attacks, defence in depth.', learners: '11.3k', rating: 4.8 },
  { id: 'ml', title: 'Machine Learning', category: 'technical', icon: 'Brain', level: 'Advanced', modules: 16, progress: 15, accent: '#3b82f6', desc: 'Features, models, evaluation and practical pipelines.', learners: '22.7k', rating: 4.9 },
  { id: 'genai', title: 'Generative AI & Prompting', category: 'technical', icon: 'Sparkles', level: 'All levels', modules: 7, progress: 30, accent: '#4f46e5', desc: 'Prompt patterns, retrieval, evaluation and safety.', learners: '17.4k', rating: 4.8 },
  { id: 'sysdesign', title: 'System Design', category: 'technical', icon: 'Layers', level: 'Advanced', modules: 11, progress: 0, accent: '#22c55e', desc: 'Scale, caching, consistency and trade-offs.', learners: '8.6k', rating: 4.9 },
  { id: 'english', title: 'Business English', category: 'communication', icon: 'MessagesSquare', level: 'Intermediate', modules: 9, progress: 55, accent: '#16a34a', desc: 'Clear, confident writing and speaking at work.', learners: '18.2k', rating: 4.7 },
  { id: 'speaking', title: 'Public Speaking', category: 'communication', icon: 'Mic', level: 'All levels', modules: 7, progress: 0, accent: '#8b5cf6', desc: 'Structure, delivery and calm under pressure.', learners: '13.5k', rating: 4.8 },
  { id: 'email', title: 'Professional Email Writing', category: 'communication', icon: 'Mail', level: 'Beginner', modules: 5, progress: 0, accent: '#4f46e5', desc: 'Tone, brevity and structure that gets replies.', learners: '9.1k', rating: 4.6 },
  { id: 'interview', title: 'Interview Preparation', category: 'communication', icon: 'Briefcase', level: 'All levels', modules: 8, progress: 0, accent: '#3b82f6', desc: 'Stories, technical rounds and negotiation.', learners: '21.3k', rating: 4.9 },
  { id: 'spanish', title: 'Spanish', category: 'languages', icon: 'Languages', level: 'A1 → B2', modules: 12, progress: 12, accent: '#22c55e', desc: 'Everyday conversation, grammar and listening.', learners: '26.4k', rating: 4.7 },
  { id: 'japanese', title: 'Japanese', category: 'languages', icon: 'Languages', level: 'N5 → N3', modules: 14, progress: 0, accent: '#f97316', desc: 'Kana, kanji and polite conversation patterns.', learners: '16.8k', rating: 4.8 },
  { id: 'aptitude', title: 'Quantitative Aptitude', category: 'essentials', icon: 'Calculator', level: 'All levels', modules: 10, progress: 47, accent: '#4f46e5', desc: 'Speed, pattern recognition and timed drills.', learners: '30.2k', rating: 4.6 },
  { id: 'logic', title: 'Logical Reasoning', category: 'essentials', icon: 'Puzzle', level: 'All levels', modules: 8, progress: 0, accent: '#16a34a', desc: 'Deduction, sequences and argument analysis.', learners: '12.9k', rating: 4.5 },
  { id: 'finance', title: 'Financial Literacy', category: 'essentials', icon: 'Wallet', level: 'Beginner', modules: 6, progress: 0, accent: '#7c5cfc', desc: 'Budgeting, compounding and risk basics.', learners: '10.4k', rating: 4.6 },
  { id: 'uiux', title: 'UI/UX Design', category: 'essentials', icon: 'PenTool', level: 'Beginner → Pro', modules: 10, progress: 0, accent: '#8b5cf6', desc: 'Research, flows, systems and visual craft.', learners: '18.7k', rating: 4.8 },
]

export const featured = ['python', 'dsa', 'genai', 'english', 'uiux', 'ml']

export const modules = [
  { id: 1, title: 'Foundations & mental model', lessons: 4, done: true, minutes: 38 },
  { id: 2, title: 'Working with data', lessons: 5, done: true, minutes: 52 },
  { id: 3, title: 'List comprehensions', lessons: 4, done: false, minutes: 44, current: true },
  { id: 4, title: 'Functions & closures', lessons: 5, done: false, minutes: 56 },
  { id: 5, title: 'Errors & exceptions', lessons: 3, done: false, minutes: 31 },
  { id: 6, title: 'Iterators & generators', lessons: 5, done: false, minutes: 61 },
  { id: 7, title: 'Modules & packaging', lessons: 4, done: false, minutes: 40 },
  { id: 8, title: 'Testing essentials', lessons: 4, done: false, minutes: 47 },
]

export const questions = [
  {
    id: 1,
    difficulty: 'easy',
    type: 'code',
    text: 'Which expression returns a new list of the squared values of `nums`?',
    options: ['[n * n for n in nums]', 'nums.map(n => n * n)', 'list(n ** 2, nums)', 'for n in nums: n * n'],
    answer: 0,
    explanation: 'A list comprehension builds a new list by evaluating `n * n` for every item in `nums`.',
  },
  {
    id: 2,
    difficulty: 'medium',
    type: 'concept',
    text: 'A comprehension with a filter clause runs the filter expression before the output expression. What is the order?',
    options: ['Filter, then output', 'Output, then filter', 'Both at the same time', 'Order is undefined'],
    answer: 0,
    explanation: 'For each item the `if` clause is tested first. Only items that pass reach the output expression.',
  },
  {
    id: 3,
    difficulty: 'medium',
    type: 'code',
    text: 'What does `[x for x in range(3) for y in range(2)]` produce in length?',
    options: ['6 items', '3 items', '2 items', '9 items'],
    answer: 0,
    explanation: 'The loops nest: 3 outer values × 2 inner values = 6 items.',
  },
  {
    id: 4,
    difficulty: 'hard',
    type: 'concept',
    text: 'Which statement about generator expressions is correct?',
    options: [
      'They produce values lazily and keep memory flat.',
      'They evaluate every value up front.',
      'They always return a list.',
      'They cannot be iterated twice.',
    ],
    answer: 0,
    explanation: 'A generator expression yields one value at a time, so memory use stays flat on large inputs.',
  },
  {
    id: 5,
    difficulty: 'easy',
    type: 'concept',
    text: 'What is the result of `len({x for x in [1, 1, 2]})`?',
    options: ['2', '3', '1', 'Error'],
    answer: 0,
    explanation: 'A set comprehension removes duplicates, so the set holds 1 and 2.',
  },
  {
    id: 6,
    difficulty: 'medium',
    type: 'code',
    text: 'Which comprehension safely reads a possibly missing key?',
    options: [
      '[d.get("k") for d in rows]',
      '[d["k"] for d in rows]',
      '[rows.k for d in rows]',
      '[d.k for d in rows]',
    ],
    answer: 0,
    explanation: '`dict.get` returns `None` instead of raising `KeyError` for a missing key.',
  },
  {
    id: 7,
    difficulty: 'hard',
    type: 'concept',
    text: 'A nested comprehension over a huge matrix risks which problem?',
    options: [
      'High memory from materialising the full result',
      'A syntax error',
      'Losing the outer loop variable',
      'Automatic lazy evaluation',
    ],
    answer: 0,
    explanation: 'A list comprehension materialises every value at once. Use a generator to keep memory flat.',
  },
  {
    id: 8,
    difficulty: 'easy',
    type: 'concept',
    text: 'Comprehensions are usually preferred over `for` + `append` because they are…',
    options: ['Shorter and often faster', 'Always slower', 'Required by Python', 'Only for numbers'],
    answer: 0,
    explanation: 'They express intent in one statement and avoid repeated method lookups in Python.',
  },
  {
    id: 9,
    difficulty: 'medium',
    type: 'code',
    text: 'What does `[x if x > 1 else 0 for x in [0, 1, 2]]` return?',
    options: ['[0, 0, 2]', '[0, 1, 2]', '[2]', '[1, 2]'],
    answer: 0,
    explanation: 'The conditional expression sits in the output slot, so it maps each value to a new value.',
  },
  {
    id: 10,
    difficulty: 'hard',
    type: 'concept',
    text: 'Which is the strongest reason to avoid side effects inside a comprehension?',
    options: [
      'It hides state changes and breaks readability',
      'Python forbids side effects',
      'It always raises an exception',
      'It disables the GIL',
    ],
    answer: 0,
    explanation: 'A comprehension should build a value. Side effects hide intent and make debugging harder.',
  },
]

export const focusAreas = [
  { topic: 'Generators & lazy evaluation', mastery: 38, zone: 'blindspot', concepts: 4 },
  { topic: 'Closures & scope', mastery: 46, zone: 'discovery', concepts: 3 },
  { topic: 'Error handling patterns', mastery: 52, zone: 'discovery', concepts: 5 },
  { topic: 'Async concurrency', mastery: 44, zone: 'blindspot', concepts: 6 },
]

export const activity = [
  { title: 'Completed module 2 — Working with data', meta: 'Python · 52 min · +100 XP', time: '2h ago', icon: 'CheckCircle2', tone: '#7c5cfc' },
  { title: 'Earned badge — On Fire', meta: '7-day learning streak', time: 'Yesterday', icon: 'Flame', tone: '#f97316' },
  { title: 'Module quiz scored 84%', meta: 'Confidence rose 11 points', time: 'Yesterday', icon: 'Target', tone: '#4f46e5' },
  { title: 'Class updated — Impostor', meta: 'From Discovery · 2 verification quizzes', time: '3 days ago', icon: 'Sparkles', tone: '#3b82f6' },
]

export const badgesOverall = [
  { id: 'first-spark', name: 'First Spark', desc: 'Complete your first quiz', icon: 'Sparkles', color: '#4f46e5', earned: true, date: 'Nov 12', xp: 50 },
  { id: 'on-fire', name: 'On Fire', desc: '7-day learning streak', icon: 'Flame', color: '#f97316', earned: true, date: 'Dec 02', xp: 120 },
  { id: 'unstoppable', name: 'Unstoppable', desc: 'Reach a 30-day streak', icon: 'Rocket', color: '#8b5cf6', earned: false, progress: 40, xp: 500 },
  { id: 'polyglot', name: 'Polyglot', desc: 'Start courses in 3 categories', icon: 'Globe', color: '#16a34a', earned: true, date: 'Nov 28', xp: 150 },
  { id: 'night-owl', name: 'Night Owl', desc: 'Study after 11 PM', icon: 'Moon', color: '#8a7bff', earned: true, date: 'Nov 19', xp: 60 },
  { id: 'early-bird', name: 'Early Bird', desc: 'Study before 7 AM', icon: 'Sunrise', color: '#22c55e', earned: false, progress: 0, xp: 60 },
  { id: 'clean-player', name: 'Clean Player', desc: '20 quizzes, zero violations', icon: 'ShieldCheck', color: '#7c5cfc', earned: false, progress: 65, xp: 250 },
  { id: 'speed-demon', name: 'Speed Demon', desc: '10 hard answers under par time', icon: 'Zap', color: '#4f46e5', earned: false, progress: 60, xp: 200 },
  { id: 'level-10', name: 'Level 10', desc: 'Reach level 10', icon: 'TrendingUp', color: '#3b82f6', earned: false, progress: 74, xp: 300 },
]

export const badgesCourse = [
  { id: 'module-conqueror', name: 'Module Conqueror', desc: 'Finish every module of a course', icon: 'Trophy', color: '#22c55e', earned: true, date: 'Dec 04', xp: 200 },
  { id: 'perfectionist', name: 'Perfectionist', desc: 'Score 100% on a module quiz', icon: 'Star', color: '#16a34a', earned: true, date: 'Nov 30', xp: 250 },
  { id: 'myth-buster', name: 'Myth Buster', desc: 'Resolve 10 misconceptions', icon: 'Bug', color: '#f97316', earned: false, progress: 70, xp: 220 },
  { id: 'confidence-unlocked', name: 'Confidence Unlocked', desc: 'Move from Impostor to Mastery', icon: 'Unlock', color: '#3b82f6', earned: false, progress: 25, xp: 400 },
  { id: 'explorers-lantern', name: "Explorer's Lantern", desc: 'Move up from Discovery', icon: 'Compass', color: '#22c55e', earned: true, date: 'Nov 22', xp: 180 },
  { id: 'total-reign', name: 'Total Reign', desc: 'Pass the Total Reign challenge', icon: 'Crown', color: '#4f46e5', earned: false, progress: 0, xp: 1000 },
  { id: 'creator', name: 'Creator', desc: 'Generate a course from your upload', icon: 'FileUp', color: '#8b5cf6', earned: false, progress: 0, xp: 300 },
  { id: 'voice-learner', name: 'Voice Learner', desc: '5 voice sessions with MT', icon: 'Mic', color: '#4f46e5', earned: true, date: 'Dec 06', xp: 150 },
]

export const scoreTrend = [
  { week: 'W1', score: 58, confidence: 42 }, { week: 'W2', score: 64, confidence: 48 },
  { week: 'W3', score: 61, confidence: 52 }, { week: 'W4', score: 72, confidence: 58 },
  { week: 'W5', score: 76, confidence: 63 }, { week: 'W6', score: 81, confidence: 69 },
  { week: 'W7', score: 79, confidence: 74 }, { week: 'W8', score: 86, confidence: 80 },
]

export const zoneMix = [
  { quiz: 'Q1', mastery: 3, impostor: 6, blindspot: 2, discovery: 4 },
  { quiz: 'Q2', mastery: 4, impostor: 7, blindspot: 1, discovery: 3 },
  { quiz: 'M1', mastery: 8, impostor: 9, blindspot: 3, discovery: 5 },
  { quiz: 'M2', mastery: 11, impostor: 8, blindspot: 2, discovery: 4 },
  { quiz: 'Q3', mastery: 6, impostor: 5, blindspot: 1, discovery: 1 },
]

export const topicMastery = [
  { topic: 'Syntax', value: 88 }, { topic: 'Data', value: 74 }, { topic: 'Functions', value: 66 },
  { topic: 'OOP', value: 52 }, { topic: 'Async', value: 44 }, { topic: 'Testing', value: 61 },
]

export const calibration = [
  { confidence: 24, accuracy: 38 }, { confidence: 32, accuracy: 44 }, { confidence: 38, accuracy: 52 },
  { confidence: 44, accuracy: 58 }, { confidence: 51, accuracy: 66 }, { confidence: 58, accuracy: 63 },
  { confidence: 63, accuracy: 72 }, { confidence: 70, accuracy: 78 }, { confidence: 76, accuracy: 75 },
  { confidence: 83, accuracy: 82 }, { confidence: 88, accuracy: 90 }, { confidence: 94, accuracy: 88 },
]

export const responseTime = [
  { type: 'Easy', actual: 18, expected: 22 }, { type: 'Medium', actual: 47, expected: 38 },
  { type: 'Hard', actual: 71, expected: 62 }, { type: 'Code', actual: 58, expected: 44 },
  { type: 'Vocab', actual: 21, expected: 25 },
]

export const classHistory = [
  { date: 'Nov 04', label: 'Discovery', body: 'First detection quiz — foundations still forming.', color: '#22c55e' },
  { date: 'Nov 12', label: 'Discovery', body: 'Confirmation quiz kept the class. LANTERN path assigned.', color: '#22c55e' },
  { date: 'Nov 22', label: 'Blind Spot', body: 'Promotion exam exposed 4 fast wrong answers in closures.', color: '#f97316' },
  { date: 'Dec 02', label: 'Impostor', body: 'Misconceptions resolved. Accuracy up, confidence still low.', color: '#3b82f6' },
  { date: 'Dec 08', label: 'Impostor', body: 'Calibration improved 11 points after ANCHOR module 2.', color: '#3b82f6' },
]

export const misconceptions = [
  { week: 'W4', resolved: 1, open: 8 }, { week: 'W5', resolved: 2, open: 7 },
  { week: 'W6', resolved: 4, open: 6 }, { week: 'W7', resolved: 5, open: 4 },
  { week: 'W8', resolved: 7, open: 2 },
]

export const heatmap = Array.from({ length: 182 }, (_, i) => {
  const seed = Math.sin(i * 12.9898) * 43758.5453
  const v = Math.abs(seed - Math.floor(seed))
  return v > 0.78 ? 4 : v > 0.58 ? 3 : v > 0.4 ? 2 : v > 0.24 ? 1 : 0
})

export const assessments = [
  { id: 'detection', name: 'Class Detection', desc: '10–15 questions · global timer · establishes a provisional class.', questions: 12, minutes: 10, status: 'done', score: '84%', date: 'Dec 08' },
  { id: 'confirmation', name: 'Class Confirmation', desc: 'Harder mix · per-question timer · confirms your final class.', questions: 12, minutes: 12, status: 'available', questionsLabel: '12 questions' },
  { id: 'reign', name: 'Total Reign Challenge', desc: 'Optional mastery gauntlet. 10 extra-hard questions, tight clock.', questions: 10, minutes: 9, status: 'locked' },
  { id: 'module-python-2', name: 'Module 2 Assessment', desc: 'Python · data handling · proctored, fresh questions each attempt.', questions: 32, minutes: 38, status: 'available' },
  { id: 'promotion', name: 'Promotion Exam', desc: 'Re-assess your class. Unlocks after 2 modules or 7 days.', questions: 24, minutes: 22, status: 'locked', note: 'Unlocks in 2 days' },
]

export const uploads = [
  { id: 'u1', name: 'Operating Systems — Lecture Notes.pdf', size: '4.2 MB', pages: 86, status: 'ready', course: 'OS Fundamentals', modules: 7, progress: 0 },
  { id: 'u2', name: 'Organic Chemistry Ch.1-4.docx', size: '1.1 MB', pages: 34, status: 'ready', course: 'Organic Chemistry', modules: 5, progress: 24 },
  { id: 'u3', name: 'Statistics Handout.pdf', size: '2.8 MB', pages: 52, status: 'processing', course: 'Statistics Essentials', modules: 0, progress: 0 },
]

export const selectedCourses = [
  { ...courses[0] },
  { ...courses[3] },
  { ...courses[13] },
]

export const notifications = [
  { id: 1, title: 'Promotion exam unlocks in 2 days', meta: 'Finish 2 more modules to unlock now', icon: 'Timer', time: '5m' },
  { id: 2, title: 'Badge earned — Voice Learner', meta: '5 voice sessions with MT', icon: 'Mic', time: '2h' },
  { id: 3, title: 'New concept detected in Python', meta: 'Pattern matching added to module 6', icon: 'Sparkles', time: '1d' },
]

export const mtSuggestions = [
  'Explain closures simply',
  'Quiz me on comprehensions',
  'Why was I marked Impostor?',
  'Review my weak topics',
]

export const mtReplies = [
  'Let us start from the idea behind it. A closure keeps the variables it needs, even after the outer function ends. Would you like an analogy first, or the formal definition?',
  'I looked at your last 12 answers. You were right 10 times, but you changed your answer 7 times. That pattern is why your class is Impostor — not a knowledge gap.',
  'Your weakest concept is generators: 38% mastery, and two misconceptions are still open. I can rebuild it in four small steps. Shall we start?',
  'Here is a quick check: what does `[x * 2 for x in range(3)]` return? Pick an answer and tell me how sure you are, 1 to 5.',
]
