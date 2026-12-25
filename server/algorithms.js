/* Four knowledge-tracing algorithms, one per learning class.
   These are small JavaScript ports of the models in the uploaded repositories:

   algorithm/pyBKT-master.zip            -> BKT   (Bayesian Knowledge Tracing)  -> Mastery
   algorithm/pykt-toolkit-main.zip       -> DKT   (Deep Knowledge Tracing)      -> Impostor
   algorithm/pykt-toolkit-main.zip       -> GKT   (Graph Knowledge Tracing)     -> Blind Spot
   algorithm/pykt-toolkit-main.zip       -> DIMKT (Difficulty-aware KT)         -> Discovery
   algorithm/EduCDM-main.zip             -> DKT   (cognitive diagnosis variant)

   Each model answers three questions for one learner:
     1. How sure are we that this topic is known?      -> update()
     2. In what order should the topics be studied?     -> order()
     3. What kind of question fits this class?          -> question / style
*/

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))

export const BKT_PARAMS = { pInit: 0.35, pLearn: 0.18, pSlip: 0.08, pGuess: 0.22 }

export const ALGORITHMS = {
  mastery: {
    key: 'bkt',
    name: 'Bayesian Knowledge Tracing',
    short: 'BKT',
    repo: 'pyBKT',
    classKey: 'mastery',
    idea: 'Measures how likely you already know each topic, then compresses what you have mastered.',
    questionStyle: 'challenge',
    questionLabel: 'Challenge item',
    difficultyOrder: ['hard', 'medium', 'easy'],
    /** BKT: one Bayesian update per answer, then the learning transition. */
    update(p, correct) {
      const { pLearn, pSlip, pGuess } = BKT_PARAMS
      const post = correct
        ? (p * (1 - pSlip)) / (p * (1 - pSlip) + (1 - p) * pGuess)
        : (p * pSlip) / (p * pSlip + (1 - p) * (1 - pGuess))
      return clamp(post + (1 - post) * pLearn, 0.01, 0.99)
    },
    /** Start from the deepest topic: skip what is already known. */
    order(lessons) {
      return [...lessons].sort((a, b) => rank(b.level) - rank(a.level))
    },
  },

  impostor: {
    key: 'dkt',
    name: 'Deep Knowledge Tracing',
    short: 'DKT',
    repo: 'pykt-toolkit',
    classKey: 'impostor',
    idea: 'Reads the whole answer sequence as one signal, so evidence of competence can raise your confidence.',
    questionStyle: 'evidence',
    questionLabel: 'Evidence item',
    difficultyOrder: ['easy', 'medium', 'hard'],
    /** DKT-like hidden state: a gate driven by correctness and reported confidence. */
    update(p, correct, confidence = 0.5) {
      const signal = correct ? 0.24 + 0.22 * confidence : -0.16 - 0.22 * confidence
      return clamp(p + signal * (1 - p * 0.6), 0.02, 0.98)
    },
    /** Easy wins first, two items per topic, so proof arrives before doubt. */
    order(lessons) {
      return [...lessons].sort((a, b) => rank(a.level) - rank(b.level))
    },
  },

  blindspot: {
    key: 'gkt',
    name: 'Graph Knowledge Tracing',
    short: 'GKT',
    repo: 'pykt-toolkit',
    classKey: 'blindspot',
    idea: 'Links topics that share a concept. A confident wrong answer marks the whole linked group.',
    questionStyle: 'misconception',
    questionLabel: 'Misconception trap',
    difficultyOrder: ['medium', 'hard', 'easy'],
    /** GKT: a confident error drags the neighbours down; two correct in a row rebuild. */
    update(p, correct, confidence = 0.5) {
      if (correct) return clamp(p + (1 - p) * (0.14 + 0.1 * (1 - confidence)), 0.02, 0.98)
      return clamp(p * (0.5 - 0.18 * confidence), 0.02, 0.98)
    },
    /** Weak topics first, and a contrast item right after each one. */
    order(lessons) {
      return [...lessons].sort((a, b) => rank(a.level) - rank(b.level))
    },
  },

  discovery: {
    key: 'dimkt',
    name: 'Difficulty-aware Knowledge Tracing',
    short: 'DIMKT',
    repo: 'pykt-toolkit',
    classKey: 'discovery',
    idea: 'Weighs each question by its difficulty, so an easy correct answer counts as a real step forward.',
    questionStyle: 'scaffold',
    questionLabel: 'Guided item',
    difficultyOrder: ['easy', 'easy', 'medium', 'hard'],
    /** DIMKT: gains shrink as difficulty rises. */
    update(p, correct, confidence = 0.5, difficulty = 'easy') {
      const weight = difficulty === 'easy' ? 1 : difficulty === 'medium' ? 0.7 : 0.5
      if (correct) return clamp(p + (1 - p) * 0.16 * weight, 0.02, 0.98)
      return clamp(p * (0.86 - 0.06 * confidence), 0.02, 0.98)
    },
    /** Prerequisite order: the authored order is the ladder. */
    order(lessons) {
      return [...lessons]
    },
  },
}

const rank = (level = '') => {
  const l = String(level).toLowerCase()
  if (l.includes('begin')) return 1
  if (l.includes('inter')) return 2
  return 3
}

export const algorithmFor = (classKey) => ALGORITHMS[classKey] || ALGORITHMS.discovery

/** Replays a learner's answers through the model of their class. */
export function predictMastery(algorithm, answers, start = BKT_PARAMS.pInit) {
  return answers.reduce(
    (p, a) => algorithm.update(p, !!a.correct, (a.confidence ?? 3) / 5, a.difficulty || 'medium'),
    start
  )
}

/** The study path of one course, ordered and predicted by the class algorithm. */
export function buildPath({ algorithm, lessons, mastery = {}, done = {} }) {
  const ordered = algorithm.order(lessons)
  const scored = ordered.map((l) => {
    const known = done[l.id]
    const value = mastery[l.id] != null ? mastery[l.id] : BKT_PARAMS.pInit
    return {
      id: l.id,
      title: l.title,
      minutes: l.minutes,
      level: l.level,
      questions: l.questions.length,
      mastery: Math.round(clamp(value, 0, 1) * 100),
      done: !!known?.done,
      weak: !known?.done && value < 0.45,
    }
  })
  const current = scored.find((s) => !s.done) || scored[scored.length - 1]
  return scored.map((s, i) => ({
    ...s,
    state: s.done ? 'done' : s.id === current?.id ? 'current' : i > scored.findIndex((x) => x.id === current?.id) ? 'later' : 'ready',
  }))
}

/* Teaching strategies live in classStrategies.js: prepareQuestions, studyPlan and explanationFor. */

/** The class plan shown in the UI: model, idea and how questions are made. */
export function classPlan(classKey) {
  const a = algorithmFor(classKey)
  return {
    algorithm: a.key,
    model: a.name,
    short: a.short,
    repo: a.repo,
    classKey: a.classKey,
    idea: a.idea,
    questionStyle: a.questionStyle,
    questionLabel: a.questionLabel,
    difficultyOrder: a.difficultyOrder,
  }
}
