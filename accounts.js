import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { promisify } from 'node:util'
import { starter } from './src/starter-avatars.js'

const deriveKey = promisify(scrypt)
const digest = (token) => createHash('sha256').update(token).digest('hex')
const cookie = 'ludo_session'
const lifetime = 60 * 60 * 24 * 30
const windowMs = 60_000
const attempts = new Map()
let database
let pending = 0

function db() {
  if (database) return database
  database = new DatabaseSync(process.env.LUDO_ACCOUNTS_DB || join(homedir(), '.ludo3-accounts.sqlite'))
  database.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS accounts (
      email TEXT PRIMARY KEY, name TEXT NOT NULL, salt TEXT NOT NULL, hash TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY, email TEXT NOT NULL REFERENCES accounts(email), expires INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS sessions_expires ON sessions(expires);
  `)
  if (!database.prepare('PRAGMA table_info(accounts)').all().some(({ name }) => name === 'avatar'))
    database.exec("ALTER TABLE accounts ADD COLUMN avatar TEXT NOT NULL DEFAULT 'fox'")
  return database
}

function sessionToken(req) {
  const value = req.headers.cookie?.match(/(?:^|;\s*)ludo_session=([0-9a-f]{64})(?=;|$)/)?.[1]
  return value ? digest(value) : null
}

function writeCookie(req, res, value, age) {
  const secure = req.socket.encrypted || req.headers.origin?.startsWith('https://')
  const duration = age == null ? '' : `; Max-Age=${age}`
  res.setHeader('Set-Cookie', `${cookie}=${value}; Path=/; HttpOnly; SameSite=Lax${duration}${secure ? '; Secure' : ''}`)
}

function respond(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify(body))
}

async function readInput(req) {
  let size = 0
  const chunks = []
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length
    if (size > 4096) {
      req.resume()
      return null
    }
    chunks.push(chunk)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    return null
  }
}

function mayAttempt(req) {
  const now = Date.now()
  const address = req.socket.remoteAddress
  let entry = attempts.get(address)
  if (!entry || now >= entry.until) {
    for (const [key, value] of attempts) if (now >= value.until) attempts.delete(key)
    if (attempts.size >= 4096) return false
    entry = { count: 0, until: now + windowMs }
    attempts.set(address, entry)
  }
  return pending < 8 && ++entry.count <= 16
}

export async function accounts(req, res) {
  const action = req.url.split('?', 1)[0]
  const session = sessionToken(req)
  try {
    if (req.method === 'GET' && action === '/api/account/session') {
      const account = session && db().prepare(`
        SELECT accounts.name, accounts.avatar FROM sessions JOIN accounts USING (email)
        WHERE token=? AND expires>?
      `).get(session, Date.now())
      return respond(res, 200, { account: account || null })
    }
    if (req.method !== 'POST' || !['/api/account/login', '/api/account/register', '/api/account/logout', '/api/account/profile'].includes(action))
      return respond(res, 404, { error: 'Account endpoint unavailable.' })
    if (req.headers['sec-fetch-site'] === 'cross-site' ||
        req.headers['content-type']?.split(';')[0].trim() !== 'application/json')
      return respond(res, 403, { error: 'Invalid account request.' })
    if (action.endsWith('/logout')) {
      if (session) db().prepare('DELETE FROM sessions WHERE token=?').run(session)
      writeCookie(req, res, '', 0)
      return respond(res, 200, { account: null })
    }
    if (action.endsWith('/profile')) {
      const input = await readInput(req)
      const name = typeof input?.name === 'string' ? input.name.trim() : ''
      const avatar = starter(input?.avatar).id
      if (!/^[\p{L}\p{N}][\p{L}\p{N} _.-]{0,11}$/u.test(name))
        return respond(res, 400, { error: 'Enter a valid display name.' })
      const store = db()
      const account = session && store.prepare('SELECT email FROM sessions WHERE token=? AND expires>?').get(session, Date.now())
      if (!account) return respond(res, 401, { error: 'Sign in again before editing this account.' })
      if (store.prepare('SELECT 1 FROM accounts WHERE name=? COLLATE NOCASE AND email<>?').get(name, account.email))
        return respond(res, 409, { error: 'That player name is already in use.' })
      store.prepare('UPDATE accounts SET name=?, avatar=? WHERE email=?').run(name, avatar, account.email)
      return respond(res, 200, { account: { name, avatar } })
    }
    if (!mayAttempt(req)) return respond(res, 429, { error: 'Too many attempts. Try again in a minute.' })
    pending++
    try {
      const input = await readInput(req)
      const email = typeof input?.email === 'string' ? input.email.trim().toLowerCase() : ''
      const password = input?.password
      const name = typeof input?.name === 'string' ? input.name.trim() : ''
      const register = action.endsWith('/register')
      const identifier = typeof input?.identifier === 'string' ? input.identifier.trim() : email
      const byEmail = register || identifier.includes('@')
      const login = register ? email : identifier
      if (login.length > 254 || !login || (byEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(login)) ||
          typeof password !== 'string' || password.length < 8 || password.length > 128 ||
          (register && !/^[\p{L}\p{N}][\p{L}\p{N} _.-]{0,11}$/u.test(name)))
        return respond(res, 400, { error: 'Check your sign-in details. Passwords must contain 8–128 characters.' })

      const store = db()
      const matching = byEmail
        ? store.prepare('SELECT * FROM accounts WHERE email=?').all(login.toLowerCase())
        : store.prepare('SELECT * FROM accounts WHERE name=? COLLATE NOCASE LIMIT 2').all(login)
      if (matching.length > 1) return respond(res, 401, { error: 'More than one account uses that name. Sign in with your email.' })
      let [profile] = matching
      const salt = register || !profile ? randomBytes(16).toString('hex') : profile.salt
      const key = await deriveKey(password, salt, 64)
      if (register) {
        if (store.prepare('SELECT 1 FROM accounts WHERE name=? COLLATE NOCASE').get(name))
          return respond(res, 409, { error: 'That player name is already in use.' })
        const avatar = starter(input.avatar).id
        const inserted = store.prepare('INSERT OR IGNORE INTO accounts (email, name, salt, hash, avatar) VALUES (?, ?, ?, ?, ?)').run(email, name, salt, key.toString('hex'), avatar)
        if (!inserted.changes) return respond(res, 409, { error: 'An account already uses this email. Try signing in.' })
        profile = { email, name, avatar }
      } else if (!profile || !timingSafeEqual(key, Buffer.from(profile.hash, 'hex'))) {
        return respond(res, 401, { error: 'Email, username or password is incorrect.' })
      }
      const token = randomBytes(32).toString('hex')
      if (session) store.prepare('DELETE FROM sessions WHERE token=?').run(session)
      store.prepare('DELETE FROM sessions WHERE expires<=?').run(Date.now())
      store.prepare('INSERT INTO sessions VALUES (?, ?, ?)').run(digest(token), profile.email, Date.now() + lifetime * 1000)
      writeCookie(req, res, token, input.remember === false ? null : lifetime)
      return respond(res, 200, { account: { name: profile.name, avatar: profile.avatar } })
    } finally {
      pending--
    }
  } catch (error) {
    console.error('Account request failed', error.message)
    if (!res.destroyed && !res.headersSent) respond(res, 500, { error: 'Accounts are temporarily unavailable.' })
  }
}
