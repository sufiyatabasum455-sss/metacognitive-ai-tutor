/* SQLite storage for METACOGNITIVE AI TUTOR. Uses the built-in node:sqlite driver (Node 22+). */
import { DatabaseSync } from 'node:sqlite'
import fs from 'node:fs'
import path from 'node:path'

const dataDir = path.join(import.meta.dirname, 'data')
fs.mkdirSync(dataDir, { recursive: true })
export const db = new DatabaseSync(path.join(dataDir, 'tutor.db'))

db.exec(`
PRAGMA journal_mode = DELETE;
PRAGMA synchronous = FULL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  pass_hash TEXT NOT NULL,
  salt TEXT NOT NULL,
  class_key TEXT DEFAULT 'discovery',
  xp INTEGER DEFAULT 0,
  level INTEGER DEFAULT 1,
  streak INTEGER DEFAULT 0,
  goal INTEGER DEFAULT 20,
  timezone TEXT DEFAULT 'ist',
  avatar TEXT,
  onboarding_done INTEGER DEFAULT 0,
  detection_done INTEGER DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS lesson_progress (
  user_id INTEGER NOT NULL,
  course_id TEXT NOT NULL,
  lesson_id TEXT NOT NULL,
  done INTEGER DEFAULT 0,
  best_score INTEGER DEFAULT 0,
  attempts INTEGER DEFAULT 0,
  seconds INTEGER DEFAULT 0,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, lesson_id)
);

CREATE TABLE IF NOT EXISTS answers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  course_id TEXT NOT NULL,
  lesson_id TEXT NOT NULL,
  question_id TEXT NOT NULL,
  choice INTEGER,
  correct INTEGER NOT NULL,
  confidence INTEGER NOT NULL,
  seconds INTEGER NOT NULL,
  zone TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  kind TEXT NOT NULL,
  title TEXT,
  score INTEGER DEFAULT 0,
  total INTEGER DEFAULT 0,
  confidence INTEGER DEFAULT 0,
  zone TEXT,
  strikes INTEGER DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS attempt_items (
  attempt_id INTEGER NOT NULL REFERENCES attempts(id) ON DELETE CASCADE,
  question_id TEXT NOT NULL,
  choice INTEGER,
  correct INTEGER NOT NULL,
  confidence INTEGER NOT NULL,
  seconds INTEGER NOT NULL,
  zone TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS notes (
  user_id INTEGER NOT NULL,
  lesson_id TEXT NOT NULL,
  course_id TEXT NOT NULL,
  body TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, lesson_id)
);

CREATE TABLE IF NOT EXISTS bookmarks (
  user_id INTEGER NOT NULL,
  course_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, course_id)
);

CREATE TABLE IF NOT EXISTS mastery (
  user_id INTEGER NOT NULL,
  skill TEXT NOT NULL,
  value REAL NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, skill)
);

CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  meta TEXT,
  tone TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS prefs (
  user_id INTEGER PRIMARY KEY,
  json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS uploads (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  filename TEXT NOT NULL,
  kind TEXT,
  status TEXT DEFAULT 'ready',
  pages INTEGER DEFAULT 0,
  course_id TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS custom_courses (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  title TEXT NOT NULL,
  payload TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS earned_badges (
  user_id INTEGER NOT NULL,
  badge_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, badge_id)
);
`)

/* Older databases get the columns added in later versions. */
const columns = (table) => db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name)
if (!columns('uploads').includes('course_id')) db.exec('ALTER TABLE uploads ADD COLUMN course_id TEXT')
if (!columns('users').includes('onboarding_done')) db.exec('ALTER TABLE users ADD COLUMN onboarding_done INTEGER DEFAULT 0')
if (!columns('users').includes('detection_done')) db.exec('ALTER TABLE users ADD COLUMN detection_done INTEGER DEFAULT 0')
/* A finished detection attempt is the proof that the exam really ran. */
db.exec("UPDATE users SET detection_done = 1 WHERE id IN (SELECT user_id FROM attempts WHERE kind = 'detection' AND total > 0)")
db.exec("UPDATE users SET onboarding_done = 1 WHERE id IN (SELECT user_id FROM attempts WHERE kind = 'detection' AND total > 0)")

export const now = () => new Date().toISOString()

export function one(sql, ...params) {
  return db.prepare(sql).get(...params)
}
export function all(sql, ...params) {
  return db.prepare(sql).all(...params)
}
export function run(sql, ...params) {
  return db.prepare(sql).run(...params)
}

export function addEvent(userId, kind, title, meta = '', tone = '#4f46e5') {
  run('INSERT INTO events (user_id, kind, title, meta, tone, created_at) VALUES (?,?,?,?,?,?)', userId, kind, title, meta, tone, now())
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
