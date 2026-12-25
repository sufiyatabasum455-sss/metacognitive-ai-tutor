export const cx = (...parts) => parts.filter(Boolean).join(' ')

export const fmtTime = (s) => {
  const m = Math.floor(Math.max(0, s) / 60)
  const sec = Math.max(0, s) % 60
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
}

export const zoneColor = {
  mastery: '#7c5cfc',
  impostor: '#3b82f6',
  blindspot: '#f97316',
  discovery: '#22c55e',
}

export const user = {
  name: 'Sufiya Tabasum',
  first: 'Sufiya',
  email: 'sufiya@metatutor.ai',
  level: 14,
  xp: 7480,
  xpNext: 10000,
  streak: 12,
  classKey: 'impostor',
  joined: 'Nov 2025',
}

export const levelTitles = ['Spark', 'Coder', 'Architect', 'Sage', 'Legend']
