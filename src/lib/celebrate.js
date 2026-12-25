/* Sends a reward event to the toast layer that sits above every page. */
export function celebrate(payload = {}) {
  try {
    window.dispatchEvent(new CustomEvent('mt:celebrate', { detail: payload }))
  } catch {
    /* ignore */
  }
}

/* Reads the reward fields of an API response and celebrates them once. */
export function celebrateResponse(res, levelBefore = 0) {
  if (!res) return
  const badges = Array.isArray(res.newBadges) ? res.newBadges : []
  const level = Number(res.levelUp) > levelBefore ? Number(res.levelUp) : 0
  if (badges.length || level) celebrate({ badges, level, xp: res.user?.xp })
}
