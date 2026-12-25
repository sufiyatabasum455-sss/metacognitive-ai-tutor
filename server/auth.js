import crypto from 'node:crypto'
import { one, run, now, publicUser } from './db.js'

export function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(password, salt, 64).toString('hex')
  return { hash, salt }
}

export function verifyPassword(password, salt, hash) {
  const mine = crypto.scryptSync(password, salt, 64).toString('hex')
  const a = Buffer.from(mine, 'hex')
  const b = Buffer.from(hash, 'hex')
  return a.length === b.length && crypto.timingSafeEqual(a, b)
}

export function createSession(userId) {
  const token = crypto.randomBytes(24).toString('hex')
  run('INSERT INTO sessions (token, user_id, created_at) VALUES (?,?,?)', token, userId, now())
  return token
}

export function userFromRequest(req) {
  const header = req.get('authorization') || ''
  const token = header.startsWith('Bearer ') ? header.slice(7) : null
  if (!token) return null
  const row = one('SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?', token)
  return row || null
}

export function authMiddleware(req, res, next) {
  const user = userFromRequest(req)
  if (!user) return res.status(401).json({ error: 'Please sign in again.' })
  req.user = user
  next()
}

export { publicUser }
