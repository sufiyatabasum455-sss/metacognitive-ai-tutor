/* Four teaching strategies, one per learning class.
   Each class has its own study format, question choice, difficulty ladder, explanation style
   and feedback style. The same lesson text and question bank are rebuilt for each class, so
   no two classes get the same explanation or the same question set.

   ASCEND  (mastery)    -> very short advanced rule, hard challenge items first, concise feedback
   ANCHOR  (impostor)   -> short reminder of what is already known, confidence ladder, praise for proof
   PRISM   (blindspot)  -> misconception + counterexample + comparison, trap items, corrective feedback
   LANTERN (discovery)  -> simple step-by-step explanation with a daily-life picture, easy guided items, hints
*/

export const CLASS_TEACHING = {
  mastery: {
    name: 'ASCEND',
    zone: 'Mastery',
    explanation: 'Very short rule. Advanced terms only. No basic notes.',
    questions: 'Challenge items: hard first, then medium. Basic items are skipped when harder ones exist.',
    difficulty: 'Advanced: hard → medium',
    feedback: 'Concise. The rule and the next step only.',
  },
  impostor: {
    name: 'ANCHOR',
    zone: 'Impostor',
    explanation: 'Short reminder that points out what you already know correctly.',
    questions: 'Confidence ladder: easy wins first, then climb to medium and hard.',
    difficulty: 'Gradual: easy → medium → hard',
    feedback: 'Builds confidence. Shows what you got right and what to trust.',
  },
  blindspot: {
    name: 'PRISM',
    zone: 'Blind Spot',
    explanation: 'Names the wrong assumption and compares it with the correct rule.',
    questions: 'Trap items: one option is a common misconception. Tricky items first.',
    difficulty: 'Tricky: medium → hard, with the trap item first',
    feedback: 'Corrective. Says why the wrong idea fails, with a counterexample.',
  },
  discovery: {
    name: 'LANTERN',
    zone: 'Discovery',
    explanation: 'Simple words, step by step, with a picture from daily life.',
    questions: 'Guided items with a hint. Easiest first, then medium and hard.',
    difficulty: 'Gentle: easy → medium → hard',
    feedback: 'Supportive. Walks through every step after a wrong answer.',
  },
}

const DIFFICULTY = new Set(['easy', 'medium', 'hard'])

/* ---------- question generation strategy ---------- */

/** Rebuilds the real question bank into the class style: chosen difficulty, order and hints. */
export function prepareQuestions(classKey, bank = []) {
  const list = (bank || []).filter(Boolean).map((q) => {
    const d = String(q.difficulty || '').toLowerCase()
    return { ...q, difficulty: DIFFICULTY.has(d) ? d : 'medium' }
  })
  const easy = list.filter((q) => q.difficulty === 'easy')
  const medium = list.filter((q) => q.difficulty === 'medium')
  const hard = list.filter((q) => q.difficulty === 'hard')

  /* Builds a ladder from chosen slices and tops it up to four when a level is missing. */
  const pickLadder = (e, m, h) => {
    const picked = [...e, ...m, ...h]
    const seen = new Set(picked.map((q) => q.id))
    for (const q of [...easy, ...medium, ...hard]) {
      if (picked.length >= 4) break
      if (!seen.has(q.id)) {
        picked.push(q)
        seen.add(q.id)
      }
    }
    return picked
  }

  if (classKey === 'mastery') {
    /* ASCEND: advanced items only. Hard first, then medium. Add easy items only to reach four. */
    let picked = [...hard, ...medium].slice(0, 6)
    if (picked.length < 4) picked = [...picked, ...easy.slice(0, 4 - picked.length)]
    return picked.map((q) => ({
      ...q,
      style: 'challenge',
      brief: 'ASCEND challenge. Apply the rule directly. No hints.',
      hint: '',
      challenge: true,
    }))
  }

  if (classKey === 'impostor') {
    /* ANCHOR: confidence ladder. Three easy wins first, then medium, then hard. */
    const picked = pickLadder(easy.slice(0, 3), medium.slice(0, 3), hard.slice(0, 2))
    return picked.map((q) => ({
      ...q,
      style: 'evidence',
      brief: 'ANCHOR evidence check. Answer on your own first — you know more than you think.',
      hint: '',
    }))
  }

  if (classKey === 'blindspot') {
    /* PRISM: tricky items. Trap items first, then medium and hard. Add easy items only to reach four. */
    const traps = list.filter((q) => q.style === 'misconception')
    const rest = [...medium, ...hard].filter((q) => q.style !== 'misconception')
    let picked = [...traps, ...rest].slice(0, 7)
    if (picked.length < 4) picked = [...picked, ...easy.slice(0, 4 - picked.length)]
    return picked.map((q) => ({
      ...q,
      style: 'misconception',
      brief: 'PRISM trap check. One option matches a common wrong assumption. Find it and prove why it fails.',
      hint: '',
      trap: true,
    }))
  }

  /* LANTERN: gentle ladder. Four easy steps first, then two medium and two hard, with hints. */
  const picked = pickLadder(easy.slice(0, 4), medium.slice(0, 2), hard.slice(0, 2))
  return picked.map((q) => ({
    ...q,
    style: 'scaffold',
    brief: 'LANTERN guided step. Read slowly. Use the hint if you need it.',
    hint: q.hint || 'Hint: read the question again. Find the key word, then test each option against it.',
  }))
}

/** The question preview lines of one class. The learner sees what will be asked before the quiz. */
export function questionPreview(classKey, bank = []) {
  const verb = { mastery: 'Challenge', impostor: 'Evidence check', blindspot: 'Trap check', discovery: 'Guided step' }[classKey] || 'Question'
  return (bank || []).map((q, i) => ({ n: i + 1, kind: verb, text: String(q?.text || '').trim() }))
}

/* ---------- study format strategy ---------- */

const firstSentence = (value) => {
  const s = String(value || '').trim()
  const m = s.match(/^.*?[.!?](?=\s|$)/)
  return (m ? m[0] : s).trim()
}

const clipText = (value, n = 140) => {
  const s = String(value || '').replace(/\s+/g, ' ').trim()
  return s.length > n ? `${s.slice(0, n - 1).replace(/[\s,;:.!?]+$/, '')}…` : s
}

/** Builds the lesson into the study format of one class. */
export function studyPlan(classKey, lesson, bank = []) {
  const points = Array.isArray(lesson?.points) ? lesson.points.filter(Boolean) : []
  const intro = String(lesson?.intro || '')
  const count = bank.length
  const found = count ? `You will answer ${count} question${count === 1 ? '' : 's'} in this lesson.` : ''
  const questions = questionPreview(classKey, bank)
  const strategy = CLASS_TEACHING[classKey] || CLASS_TEACHING.discovery

  if (classKey === 'mastery') {
    return {
      label: 'Power sheet',
      focus: 'Compress and extend',
      intro: `Compressed view. ${firstSentence(intro)} ${found} Hardest challenge item first. No basic notes.`.replace(/\s+/g, ' ').trim(),
      points: points.slice(-3),
      steps: ['Skim the power sheet', 'Name the one rule in your own words', 'Apply it to the hardest challenge item', 'Extend it to a new case'],
      watchOut: 'Do not re-read what you already know. Move straight to the hard item.',
      questionLabel: 'Challenge item',
      questions,
      strategy,
    }
  }

  if (classKey === 'impostor') {
    return {
      label: 'Evidence sheet',
      focus: 'Proof of competence',
      intro: `Evidence view. ${intro} ${found} You already know more than you think. Start with an easy win, then climb slowly. Answer on your own first.`.replace(/\s+/g, ' ').trim(),
      points: points.slice(0, 4),
      steps: ['Answer one easy item on your own first', 'Rate your confidence honestly', 'Read the proof of what you got right', 'Climb to the next level with the same trust'],
      watchOut: 'Trust your first correct idea. You have earned it.',
      questionLabel: 'Evidence item',
      questions,
      strategy,
    }
  }

  if (classKey === 'blindspot') {
    return {
      label: 'Trap map',
      focus: 'Confront and rebuild',
      intro: `Contrast view. ${found} Every item hides a common wrong assumption. Find it, then replace it with the true rule. ${firstSentence(intro)}`.replace(/\s+/g, ' ').trim(),
      points: points.map((p, i) => (i === 0 ? `Watch out: ${p}` : `True rule: ${p}`)),
      steps: ['Spot the assumption behind the wording', 'Say why that assumption fails', 'Compare the wrong option with the true rule', 'Re-test with the next trap item'],
      watchOut: 'Feeling sure is not the same as being right. Check the rule, not the feeling.',
      questionLabel: 'Misconception trap',
      questions,
      strategy,
    }
  }

  return {
    label: 'Guided path',
    focus: 'Illuminate the basics',
    intro: `Guided view. ${intro} ${found} We start with the easiest step and move up slowly. Each question has a hint.`.replace(/\s+/g, ' ').trim(),
    points,
    steps: ['Read the first basic idea slowly', 'Look at the simple picture', 'Try the easy guided item with a hint', 'Say the idea back in one simple line'],
    watchOut: 'Take your time. Choose Guess or Unsure when that is true.',
    questionLabel: 'Guided item',
    questions,
    strategy,
  }
}

/* ---------- explanation and feedback strategy ---------- */

const cleanCore = (value) =>
  String(value || '')
    .replace(/^Your material says:\s*/i, '')
    .replace(/^[“"]([\s\S]*)[”"]$/, '$1')
    .trim()

/* A picture from daily life for LANTERN. It matches the topic of the question. */
const ANALOGIES = [
  [/\b(type|types|int|integer|float|str|bool|boolean)\b/i, 'types are like boxes in a kitchen. One box holds numbers, another holds words. Pick the box that matches the value.'],
  [/\b(list|lists|array|arrays|index|element|elements)\b/i, 'a list is like a row of numbered lockers. Each locker has one number and holds one item.'],
  [/\b(function|functions|return|returns|argument|parameter)\b/i, 'a function is like a machine in a factory. You put input in, and one result comes out.'],
  [/\b(loop|loops|for|while|repeat|iterate|iteration)\b/i, 'a loop is like walking around a track again and again until you reach the stop sign.'],
  [/\b(variable|variables|assign|name|names)\b/i, 'a variable is like a label on a box. The label points to the box. The label is not the box itself.'],
  [/\b(string|strings|text|character)\b/i, 'a string is like a row of letters on a magnetic board. The order of the letters matters.'],
  [/\b(dict|dictionary|map|key|keys|value)\b/i, 'a dictionary is like a phone book. You look up a name and get the number next to it.'],
  [/\b(if|condition|true|false)\b/i, 'a condition is like a light switch. It is either on (true) or off (false), and the code follows that path.'],
  [/\b(operator|operators|plus|minus|divide|division|multiply)\b/i, 'operators are like kitchen tools. Each tool does one job, such as cutting or mixing.'],
  [/\b(class|classes|object|objects|method|attribute)\b/i, 'a class is like a recipe. An object is the cake you bake from it.'],
  [/\b(prompt|token|tokens|model|llm|ai)\b/i, 'a prompt is like a clear request to a helper. Clear words give a better answer.'],
  [/\b(select|query|table|database|sql|row|rows|column)\b/i, 'a database table is like a spreadsheet. Each row is one record and each column is one field.'],
  [/\b(commit|branch|merge|git|repository)\b/i, 'a git branch is like a fresh copy of a page. You can try ideas there without spoiling the main page.'],
]
const DEFAULT_ANALOGY = 'this rule is like a recipe step. Do the first step, then the next, and the result follows.'

function analogyFor(question) {
  const hay = `${question?.text || ''} ${(question?.options || []).join(' ')} ${question?.explanation || ''}`
  const hit = ANALOGIES.find(([re]) => re.test(hay))
  return hit ? hit[1] : DEFAULT_ANALOGY
}

/** The explanation after an answer, written with the strategy of the learner's class.
    It uses the real question, the picked option, the right option and the base explanation. */
export function explanationFor(classKey, question, pick = null) {
  const text = String(question?.text || '').trim()
  const options = Array.isArray(question?.options) ? question.options.map(String) : []
  const answer = Number(question?.answer)
  const right = options[answer] != null ? options[answer] : ''
  const picked = Number.isInteger(pick) && pick >= 0 && pick < options.length ? pick : null
  const wrong = picked != null && picked !== answer ? options[picked] : ''
  const baseRaw = String(question?.explanation || '').trim() || (right ? `The correct answer is “${right}”.` : '')
  const core = cleanCore(baseRaw) || 'The correct option is the one that follows the lesson rule.'
  const decoy = options.find((o, i) => i !== answer && o !== wrong) || options.find((o, i) => i !== answer) || ''
  const first = firstSentence(core)

  if (classKey === 'mastery') {
    /* ASCEND: very short, advanced rule only. No basic talk and no praise. */
    return wrong
      ? `Rule: ${clipText(first, 95)} → “${clipText(right, 70)}”. “${clipText(wrong, 55)}” breaks this rule. Apply the rule to the next case.`
      : `Rule: ${clipText(first, 95)} → “${clipText(right, 70)}”. Now apply it to a harder case.`
  }

  if (classKey === 'impostor') {
    /* ANCHOR: short reminder. Shows what is already correct and builds confidence. */
    return wrong
      ? `You know more than you think. ${clipText(first, 115)} The detail to add: “${clipText(right, 70)}” is right, not “${clipText(wrong, 55)}”. Add it, then answer the next one on your own.`
      : `You already know this. ${clipText(first, 115)} You chose “${clipText(right, 70)}” and you were right. Trust your answer on the next one.`
  }

  if (classKey === 'blindspot') {
    /* PRISM: name the misconception, explain why it fails, give a counterexample and a comparison. */
    if (wrong) {
      return `Misconception: “${clipText(wrong, 70)}” feels right, but it is the trap. Why it fails: ${clipText(core, 160)} Counterexample: this question gives “${clipText(right, 70)}”, not “${clipText(wrong, 55)}”. Compare: “${clipText(right, 70)}” follows the rule; “${clipText(wrong, 55)}” breaks it. Correction: the answer is “${clipText(right, 70)}”.`
    }
    return `Trap avoided — now check why. A common wrong pick is “${clipText(decoy, 65)}”. Rule: ${clipText(core, 160)} Compare: only “${clipText(right, 70)}” follows the rule; “${clipText(decoy, 55)}” does not.`
  }

  /* LANTERN: detailed, simple, step by step, with a picture from daily life. */
  const parts = (core.match(/[^.!?]+[.!?]+/g) || [core]).map((s) => s.trim()).filter(Boolean)
  const steps = parts.map((s, i) => `Step ${i + 2}: ${clipText(s, 150)}`).join(' ')
  const last = parts.length + 2
  const start = wrong
    ? 'That is okay. A wrong answer is only a step we have not learned yet. Let us walk through it slowly.'
    : 'Well done. You followed every step.'
  return `${start} Step 1: Read the question: “${clipText(text, 110)}”. ${steps} Step ${last}: So the answer is “${clipText(right, 80)}”${wrong ? `, not “${clipText(wrong, 60)}”` : ''}. Simple picture: ${analogyFor(question)} You are ready for the next one.`
}
