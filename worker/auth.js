/* Password hashing and sessions for the Worker using Web Crypto (PBKDF2-SHA256). */
import { one, run, now } from './db.js'

const enc = new TextEncoder()

const toHex = (bytes) =>
  [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('')

const fromHex = (hex) => {
  const s = String(hex || '')
  const out = new Uint8Array(Math.floor(s.length / 2))
  for (let i = 0; i < out.length; i += 1) out[i] = parseInt(s.slice(i * 2, i * 2 + 2), 16)
  return out
}

const randomHex = (bytes) => {
  const buf = new Uint8Array(bytes)
  crypto.getRandomValues(buf)
  return toHex(buf)
}

const ITERATIONS = 25000

async function derive(password, saltHex) {
  const key = await crypto.subtle.importKey('raw', enc.encode(String(password)), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: fromHex(saltHex), iterations: ITERATIONS },
    key,
    256
  )
  return toHex(bits)
}

export async function hashPassword(password, salt = randomHex(16)) {
  const hash = await derive(password, salt)
  return { hash, salt }
}

export async function verifyPassword(password, salt, hash) {
  const mine = await derive(password, salt)
  const a = String(mine)
  const b = String(hash || '')
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

export async function createSession(userId) {
  const token = randomHex(24)
  await run('INSERT INTO sessions (token, user_id, created_at) VALUES (?,?,?)', token, userId, now())
  return token
}

export async function userFromRequest(request) {
  const header = request.headers.get('authorization') || ''
  const token = header.startsWith('Bearer ') ? header.slice(7) : ''
  if (!token) return null
  const row = await one(
    'SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?',
    token
  )
  return row || null
}
