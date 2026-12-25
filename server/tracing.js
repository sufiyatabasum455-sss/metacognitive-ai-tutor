/* Bayesian Knowledge Tracing (BKT), ported from the pyBKT model in algorithm/pyBKT-master.zip.
   Keeps a per-skill probability that the learner knows the concept. */
import { one, run, now } from './db.js'

export const PARAMS = { pInit: 0.35, pLearn: 0.18, pSlip: 0.08, pGuess: 0.22 }

export function masteryOf(userId, skill) {
  const row = one('SELECT value FROM mastery WHERE user_id = ? AND skill = ?', userId, skill)
  return row ? row.value : PARAMS.pInit
}

export function updateMastery(userId, skill, correct) {
  const { pLearn, pSlip, pGuess } = PARAMS
  const pL = masteryOf(userId, skill)
  const post = correct
    ? (pL * (1 - pSlip)) / (pL * (1 - pSlip) + (1 - pL) * pGuess)
    : (pL * pSlip) / (pL * pSlip + (1 - pL) * (1 - pGuess))
  const next = Math.min(0.995, post + (1 - post) * pLearn)
  run(
    `INSERT INTO mastery (user_id, skill, value, updated_at) VALUES (?,?,?,?)
     ON CONFLICT(user_id, skill) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    userId,
    skill,
    next,
    now()
  )
  return next
}

/* Confidence the learner reported (1-5) plus response speed, folded into one value. */
export function confidenceScore(confidence, seconds, expected) {
  const reported = { 1: 0.1, 2: 0.3, 3: 0.5, 4: 0.72, 5: 0.92 }[confidence] ?? 0.5
  const ratio = expected > 0 ? seconds / expected : 1
  const speed = ratio <= 0.8 ? 1 : ratio <= 1.4 ? 0.8 : ratio <= 2 ? 0.55 : 0.3
  return Math.max(0, Math.min(1, reported * 0.75 + speed * 0.25))
}

export function zoneFor(correct, confidence) {
  if (correct) return confidence >= 0.6 ? 'mastery' : 'impostor'
  return confidence >= 0.6 ? 'blindspot' : 'discovery'
}

export function expectedSeconds(difficulty) {
  return difficulty === 'easy' ? 22 : difficulty === 'medium' ? 42 : 78
}

export function classFromZones(zones) {
  const entries = Object.entries(zones)
  if (!entries.length) return 'discovery'
  return entries.sort((a, b) => b[1] - a[1])[0][0]
}

export function levelFromXp(xp) {
  return Math.max(1, Math.floor(xp / 600) + 1)
}
