import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { Router } from 'express'
import asyncHandler from './async-handler.js'
import { query } from '../db/postgres.js'

const router = Router()
const deriveKey = promisify(scrypt)
const scryptOptions = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }
const passwordPattern = /^scrypt-v1\$([a-f0-9]{32})\$([a-f0-9]{128})$/
const sessionCookie = 'cse264_session'
const sessionLifetimeSeconds = 7 * 24 * 60 * 60

function readCredentials(body) {
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : ''
  const password = body?.password
  if (email.length > 254 || !/^[^@\s\0]+@[^@\s\0]+\.[^@\s\0]+$/.test(email)) {
    return null
  }
  if (typeof password !== 'string' || password.length < 8 || Buffer.byteLength(password) > 256) {
    return null
  }
  return { email, password }
}

async function hashPassword(password) {
  const salt = randomBytes(16)
  const key = await deriveKey(password, salt, 64, scryptOptions)
  return ['scrypt-v1', salt.toString('hex'), key.toString('hex')].join('$')
}

async function matchesPassword(password, storedHash) {
  const match = passwordPattern.exec(storedHash ?? '')
  // Do the same work for unknown users so a failed login gives less away.
  const salt = match ? Buffer.from(match[1], 'hex') : Buffer.alloc(16)
  const expected = match ? Buffer.from(match[2], 'hex') : Buffer.alloc(64)
  const key = await deriveKey(password, salt, 64, scryptOptions)
  return timingSafeEqual(key, expected) && match !== null
}

function hashToken(token) {
  return createHash('sha256').update(token).digest()
}

function readSessionHash(req) {
  const match = /(?:^|;\s*)cse264_session=([a-f0-9]{64})(?=;|$)/.exec(req.get('Cookie') ?? '')
  return match ? hashToken(match[1]) : null
}

function cookieOptions(req) {
  return {
    httpOnly: true,
    secure: req.secure || process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/'
  }
}

export const requireAuth = asyncHandler(async (req, res, next) => {
  res.set('Cache-Control', 'no-store')
  const tokenHash = readSessionHash(req)
  if (!tokenHash) return res.status(401).json({ error: 'Sign in required.' })

  const { rows: [user] } = await query(
    `SELECT u.id, u.name, u.email, u.role
     FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = $1 AND s.expires_at > now()`,
    [tokenHash]
  )
  if (!user) return res.status(401).json({ error: 'Sign in required.' })

  req.user = user
  next()
})

router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store')
  if (req.method === 'POST' && !req.is('application/json')) {
    return res.status(415).json({ error: 'Send an application/json request.' })
  }
  next()
})

router.post('/register', asyncHandler(async (req, res) => {
  const credentials = readCredentials(req.body)
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : ''
  if (!credentials || !name || name.length > 120 || name.includes('\0')) {
    return res.status(400).json({ error: 'Enter a name, valid email, and password of at least 8 characters.' })
  }
  if (Object.hasOwn(req.body, 'role')) {
    return res.status(400).json({ error: 'New accounts are registered as users.' })
  }

  const passwordHash = await hashPassword(credentials.password)
  const { rows: [user] } = await query(
    `INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3)
     ON CONFLICT (email) DO NOTHING RETURNING id, name, email, role`,
    [name, credentials.email, passwordHash]
  )
  if (!user) return res.status(409).json({ error: 'An account already uses this email.' })

  res.status(201).json({ user })
}))

router.post('/login', asyncHandler(async (req, res) => {
  const credentials = readCredentials(req.body)
  if (!credentials) return res.status(401).json({ error: 'Email or password is incorrect.' })

  const { rows: [account] } = await query(
    'SELECT id, name, email, role, password_hash FROM users WHERE email = $1',
    [credentials.email]
  )
  const verified = await matchesPassword(credentials.password, account?.password_hash)
  if (!verified || !account) return res.status(401).json({ error: 'Email or password is incorrect.' })

  // Only the browser receives the random token. A matching hash in the database
  // lets later requests resolve the account and its current role.
  const token = randomBytes(32).toString('hex')
  await query(
    'INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + $3::int * interval \'1 second\')',
    [hashToken(token), account.id, sessionLifetimeSeconds]
  )

  res.cookie(sessionCookie, token, { ...cookieOptions(req), maxAge: sessionLifetimeSeconds * 1000 })
  res.json({ user: { id: account.id, name: account.name, email: account.email, role: account.role } })
}))

router.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user })
})

router.post('/logout', asyncHandler(async (req, res) => {
  const tokenHash = readSessionHash(req)
  if (tokenHash) await query('DELETE FROM sessions WHERE token_hash = $1', [tokenHash])
  res.clearCookie(sessionCookie, cookieOptions(req))
  res.status(204).end()
}))

export default router
