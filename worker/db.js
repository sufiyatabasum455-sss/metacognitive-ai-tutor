/* D1 storage helpers for the Cloudflare Worker deploy. Tables match server/db.js. */
let DB = null

export function initDb(database) {
  DB = database
}

const bound = (sql, params) => DB.prepare(sql).bind(...params)

export async function one(sql, ...params) {
  return (await bound(sql, params).first()) || null
}

export async function all(sql, ...params) {
  const out = await bound(sql, params).all()
  return out?.results || []
}

export async function run(sql, ...params) {
  const res = await bound(sql, params).run()
  return {
    lastInsertRowid: Number(res?.meta?.last_row_id ?? 0),
    changes: Number(res?.meta?.changes ?? 0),
  }
}

export const now = () => new Date().toISOString()

export async function addEvent(userId, kind, title, meta = '', tone = '#4f46e5') {
  await run(
    'INSERT INTO events (user_id, kind, title, meta, tone, created_at) VALUES (?,?,?,?,?,?)',
    userId,
    kind,
    title,
    meta,
    tone,
    now()
  )
}

export function publicUser(u) {
  if (!u) return null
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    classKey: u.class_key,
    xp: u.xp,
    level: u.level,
    streak: u.streak,
    goal: u.goal,
    timezone: u.timezone,
    avatar: u.avatar,
    onboardingDone: !!u.onboarding_done,
    detectionDone: !!u.detection_done,
    joined: u.created_at,
  }
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (   id INTEGER PRIMARY KEY AUTOINCREMENT,   name TEXT NOT NULL,   email TEXT NOT NULL UNIQUE,   pass_hash TEXT NOT NULL,   salt TEXT NOT NULL,   class_key TEXT DEFAULT 'discovery',   xp INTEGER DEFAULT 0,   level INTEGER DEFAULT 1,   streak INTEGER DEFAULT 0,   goal INTEGER DEFAULT 20,   timezone TEXT DEFAULT 'ist',   avatar TEXT,   onboarding_done INTEGER DEFAULT 0,   detection_done INTEGER DEFAULT 0,   created_at TEXT NOT NULL );
CREATE TABLE IF NOT EXISTS sessions (   token TEXT PRIMARY KEY,   user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,   created_at TEXT NOT NULL );
CREATE TABLE IF NOT EXISTS lesson_progress (   user_id INTEGER NOT NULL,   course_id TEXT NOT NULL,   lesson_id TEXT NOT NULL,   done INTEGER DEFAULT 0,   best_score INTEGER DEFAULT 0,   attempts INTEGER DEFAULT 0,   seconds INTEGER DEFAULT 0,   updated_at TEXT NOT NULL,   PRIMARY KEY (user_id, lesson_id) );
CREATE TABLE IF NOT EXISTS answers (   id INTEGER PRIMARY KEY AUTOINCREMENT,   user_id INTEGER NOT NULL,   course_id TEXT NOT NULL,   lesson_id TEXT NOT NULL,   question_id TEXT NOT NULL,   choice INTEGER,   correct INTEGER NOT NULL,   confidence INTEGER NOT NULL,   seconds INTEGER NOT NULL,   zone TEXT NOT NULL,   created_at TEXT NOT NULL );
CREATE TABLE IF NOT EXISTS attempts (   id INTEGER PRIMARY KEY AUTOINCREMENT,   user_id INTEGER NOT NULL,   kind TEXT NOT NULL,   title TEXT,   score INTEGER DEFAULT 0,   total INTEGER DEFAULT 0,   confidence INTEGER DEFAULT 0,   zone TEXT,   strikes INTEGER DEFAULT 0,   created_at TEXT NOT NULL );
CREATE TABLE IF NOT EXISTS attempt_items (   attempt_id INTEGER NOT NULL REFERENCES attempts(id) ON DELETE CASCADE,   question_id TEXT NOT NULL,   choice INTEGER,   correct INTEGER NOT NULL,   confidence INTEGER NOT NULL,   seconds INTEGER NOT NULL,   zone TEXT NOT NULL );
CREATE TABLE IF NOT EXISTS notes (   user_id INTEGER NOT NULL,   lesson_id TEXT NOT NULL,   course_id TEXT NOT NULL,   body TEXT NOT NULL,   updated_at TEXT NOT NULL,   PRIMARY KEY (user_id, lesson_id) );
CREATE TABLE IF NOT EXISTS bookmarks (   user_id INTEGER NOT NULL,   course_id TEXT NOT NULL,   created_at TEXT NOT NULL,   PRIMARY KEY (user_id, course_id) );
CREATE TABLE IF NOT EXISTS mastery (   user_id INTEGER NOT NULL,   skill TEXT NOT NULL,   value REAL NOT NULL,   updated_at TEXT NOT NULL,   PRIMARY KEY (user_id, skill) );
CREATE TABLE IF NOT EXISTS events (   id INTEGER PRIMARY KEY AUTOINCREMENT,   user_id INTEGER NOT NULL,   kind TEXT NOT NULL,   title TEXT NOT NULL,   meta TEXT,   tone TEXT,   created_at TEXT NOT NULL );
CREATE TABLE IF NOT EXISTS prefs (   user_id INTEGER PRIMARY KEY,   json TEXT NOT NULL );
CREATE TABLE IF NOT EXISTS uploads (   id INTEGER PRIMARY KEY AUTOINCREMENT,   user_id INTEGER NOT NULL,   filename TEXT NOT NULL,   kind TEXT,   status TEXT DEFAULT 'ready',   pages INTEGER DEFAULT 0,   course_id TEXT,   created_at TEXT NOT NULL );
CREATE TABLE IF NOT EXISTS custom_courses (   id TEXT PRIMARY KEY,   user_id INTEGER NOT NULL,   title TEXT NOT NULL,   payload TEXT NOT NULL,   created_at TEXT NOT NULL );
CREATE TABLE IF NOT EXISTS earned_badges (   user_id INTEGER NOT NULL,   badge_id TEXT NOT NULL,   created_at TEXT NOT NULL,   PRIMARY KEY (user_id, badge_id) );
`

/* Statements for older databases. Each one fails cleanly if the column already exists. */
const ALTERS = [
  'ALTER TABLE uploads ADD COLUMN course_id TEXT',
  'ALTER TABLE users ADD COLUMN onboarding_done INTEGER DEFAULT 0',
  'ALTER TABLE users ADD COLUMN detection_done INTEGER DEFAULT 0',
]

let schemaPromise = null

export function ensureSchema() {
  if (!schemaPromise) {
    schemaPromise = (async () => {
      await DB.exec(SCHEMA)
      for (const sql of ALTERS) {
        try {
          await DB.exec(sql)
        } catch {
          /* column already exists */
        }
      }
      /* A finished detection attempt is the proof that the exam really ran. */
      await DB.exec("UPDATE users SET detection_done = 1 WHERE id IN (SELECT user_id FROM attempts WHERE kind = 'detection' AND total > 0)")
      await DB.exec("UPDATE users SET onboarding_done = 1 WHERE id IN (SELECT user_id FROM attempts WHERE kind = 'detection' AND total > 0)")
    })().catch((err) => {
      schemaPromise = null
      throw err
    })
  }
  return schemaPromise
}
