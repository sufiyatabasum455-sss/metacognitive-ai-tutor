/* Intent recognition for learner messages sent to MT.
   Rule based and explainable: each intent has a set of phrases. The label with the most
   matches wins. Low confidence falls back to "clarify". No model file is needed. */

const RULES = [
  {
    intent: 'quiz',
    patterns: [/\bquiz me\b/, /\bquiz\b/, /\btest me\b/, /\bpractice question/, /\bgive me (a |some )?questions?/, /\bask me\b/, /\bmcq\b/, /\bmultiple choice\b/],
  },
  {
    intent: 'check_answer',
    patterns: [/\bis (my|this) (answer|explanation) (correct|right)\b/, /\bcheck my (answer|work|explanation)\b/, /\bgrade my\b/, /\bdid i get\b/, /\bam i (right|correct)\b/, /\bis it correct\b/, /\bmy answer\b/],
  },
  {
    intent: 'study_guidance',
    patterns: [/\bwhat should i (study|revise|learn|do|read)\b/, /\bwhat (next|to study|to revise)\b/, /\brecommend/, /\bweak(est)? (topic|concept|area|lesson)/, /\bstudy plan\b/, /\bwhere (should|do) i start\b/, /\brevise next\b/, /\bmy (progress|mastery)\b/],
  },
  {
    intent: 'summarize',
    patterns: [/\bsummari[sz]e\b/, /\bsummary\b/, /\bkey (points|ideas)\b/, /\brecap\b/, /\bmain (idea|ideas|points)\b/, /\bin short\b/, /\bin brief\b/],
  },
  {
    intent: 'example',
    patterns: [/\bexample\b/, /\bfor instance\b/, /\bshow me (how|a|an)\b/, /\bcode sample\b/, /\breal[- ]life\b/, /\bsample\b/, /\bdemo\b/],
  },
  {
    intent: 'clarify',
    patterns: [/\bexplain (it |that )?again\b/, /\bexplain .+ again\b/, /\bsay (that|it) again\b/, /\brepeat\b/, /\bmore (detail|details|slowly)\b/, /\bsimpler?\b/, /\bsimple terms\b/, /\bdo not understand\b/, /\bdon't understand\b/, /\bconfused\b/, /\bstep by step\b/],
  },
  {
    intent: 'define',
    patterns: [/\bwhat is\b/, /\bwhat are\b/, /\bwhat's\b/, /\bdefine\b/, /\bdefinition of\b/, /\bmeaning of\b/, /\bwhat does .+ mean\b/],
  },
  {
    intent: 'explain',
    patterns: [/\bexplain\b/, /\bhow (does|do|is|are|to)\b/, /\bwhy\b/, /\bteach me\b/, /\bhelp me understand\b/, /\bwalk me through\b/, /\btell me about\b/],
  },
]

export const INTENTS = [...RULES.map((r) => r.intent), 'clarify']

/** Returns { intent, confidence, scores }. confidence is between 0 and 1. */
export function classifyIntent(message) {
  const text = String(message || '').toLowerCase().trim()
  const scores = {}
  if (!text) return { intent: 'clarify', confidence: 0, scores }
  for (const rule of RULES) {
    const hits = rule.patterns.filter((re) => re.test(text)).length
    if (hits) scores[rule.intent] = hits
  }
  const ranked = Object.entries(scores).sort((a, b) => b[1] - a[1])
  if (!ranked.length) return { intent: 'clarify', confidence: 0, scores }
  const [topIntent, topScore] = ranked[0]
  const second = ranked[1] ? ranked[1][1] : 0
  const margin = topScore / (topScore + second)
  const confidence = Math.round(Math.min(1, margin * (0.65 + 0.35 * Math.min(1, topScore / 2))) * 100) / 100
  /* A weak signal is treated as a request for clarification. */
  if (confidence < 0.4) return { intent: 'clarify', confidence, scores }
  return { intent: topIntent, confidence, scores }
}

const LEADING_PHRASES = [
  /^\s*(hey|hi|hello|ok|okay|so)\s+mt[,!.\s]+/i,
  /^\s*(please|can you|could you|would you|help me( to)?)\s+/i,
  /^\s*(explain|define|summari[sz]e|describe|tell me about|teach me about|teach me|walk me through|clarify)\s+/i,
  /^\s*(what is|what are|what's|what does|what do|how does|how do|how is|how are|why is|why do|why does)\s+/i,
  /^\s*(give me|show me|tell me)\s+(an?|some)?\s*(example|examples|instance|code sample|sample)\s*(of|for|about)?\s*/i,
  /^\s*(quiz me|test me|ask me|practice)\s*(on|about|with)?\s*/i,
  /^\s*(again|it|that|this)\s+/i,
  /^\s*(a|an|the)\s+/i,
]

/** Removes the question words so only the topic is left for retrieval. */
export function queryText(message) {
  let text = String(message || '').trim()
  for (let pass = 0; pass < 3; pass += 1) {
    let changed = false
    for (const re of LEADING_PHRASES) {
      const next = text.replace(re, '')
      if (next !== text) {
        text = next
        changed = true
      }
    }
    if (!changed) break
  }
  return text.replace(/[?!.]+$/g, '').replace(/\s+/g, ' ').trim() || String(message || '').trim()
}
