import { isIP } from 'node:net'
import { Router } from 'express'
import { query } from '../db/postgres.js'
import { requireAuth } from './auth.js'

const router = Router()
const serverFields = new Set(['name', 'region', 'status', 'planId', 'ipAddress'])
const maxInt = 2_147_483_647
const maxQuotaGb = 9_223_372_036
// Keep expiries in the four-digit year format used by the dashboard.
const maxDurationDays = 365_000
const statuses = new Set(['online', 'maintenance', 'offline'])

router.use(requireAuth, (req, res, next) => {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Administrator access required.' })
  }
  if ((req.method === 'POST' || req.method === 'PATCH') && !req.is('application/json')) {
    return res.status(415).json({ error: 'Send an application/json request.' })
  }
  next()
})

function readServerFields(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null

  const keys = Object.keys(body)
  if (!keys.length || keys.some(key => !serverFields.has(key))) return null

  const fields = {}
  for (const key of keys) {
    const value = body[key]
    if (key === 'planId') {
      if (value !== null && (!Number.isInteger(value) || value < 1 || value > maxInt)) return null
      fields.planId = value
      continue
    }
    if (key === 'ipAddress') {
      if (value === null) {
        fields.ipAddress = null
        continue
      }
      if (typeof value !== 'string' || value.includes('%') || !isIP(value.trim())) return null
      fields.ipAddress = value.trim()
      continue
    }
    if (typeof value !== 'string' || !value.trim() || value.includes('\0')) return null
    fields[key] = value.trim()
  }
  if (fields.name?.length > 120 || fields.region?.length > 40) return null
  if (fields.status && !statuses.has(fields.status)) return null

  return fields
}

function handleWriteError(error, res, next) {
  if (error.code === '23505' && error.constraint === 'servers_region_name_key') {
    return res.status(409).json({ error: 'A server with this name already exists in this region.' })
  }
  if (error.code === '23503' && error.constraint === 'servers_plan_id_fkey') {
    return res.status(400).json({ error: 'Choose an existing plan or make the server shared.' })
  }
  return next(error)
}

router.post('/servers', async (req, res, next) => {
  const fields = readServerFields(req.body)
  if (!fields?.name || !fields.region) {
    return res.status(400).json({ error: 'Enter a server name and region. Check the status, plan access, and optional IPv4 or IPv6 address.' })
  }

  try {
    const { rows: [server] } = await query(
      `INSERT INTO servers (name, region, status, plan_id, ip_address)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, name, region, status, plan_id AS "planId", host(ip_address) AS "ipAddress"`,
      [fields.name, fields.region, fields.status ?? 'offline', fields.planId ?? null, fields.ipAddress ?? null]
    )
    res.status(201).json({ server })
  } catch (error) {
    handleWriteError(error, res, next)
  }
})

router.patch('/servers/:id', async (req, res, next) => {
  const id = Number(req.params.id)
  if (!/^[1-9][0-9]*$/.test(req.params.id) || id > maxInt) {
    return res.status(400).json({ error: 'Enter a valid server ID.' })
  }
  const fields = readServerFields(req.body)
  if (!fields) {
    return res.status(400).json({ error: 'Provide a valid name, region, status, plan assignment, or IPv4 or IPv6 address to update.' })
  }

  try {
    const { rows: [server] } = await query(
      `UPDATE servers
       SET name = COALESCE($1, name),
           region = COALESCE($2, region),
           status = COALESCE($3, status),
           plan_id = CASE WHEN $4 THEN $5 ELSE plan_id END,
           ip_address = CASE WHEN $6 THEN $7 ELSE ip_address END
       WHERE id = $8
       RETURNING id, name, region, status, plan_id AS "planId", host(ip_address) AS "ipAddress"`,
      [fields.name ?? null, fields.region ?? null, fields.status ?? null,
        fields.planId !== undefined, fields.planId ?? null,
        fields.ipAddress !== undefined, fields.ipAddress ?? null, id]
    )
    if (!server) return res.status(404).json({ error: 'Server not found.' })
    res.json({ server })
  } catch (error) {
    handleWriteError(error, res, next)
  }
})

router.post('/plans', async (req, res, next) => {
  const { name, quotaGb, durationDays, devices } = req.body ?? {}
  if (typeof name !== 'string' || !name.trim() || name.trim().length > 120 || name.includes('\0')) {
    return res.status(400).json({ error: 'Enter a plan name of up to 120 characters.' })
  }
  const planName = name.trim()
  const slug = planName.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '')
  if (!slug) {
    return res.status(400).json({ error: 'The plan name must contain a letter or number.' })
  }
  if (!Number.isInteger(quotaGb) || quotaGb < 1 || quotaGb > maxQuotaGb ||
      !Number.isInteger(durationDays) || durationDays < 1 || durationDays > maxDurationDays ||
      !Number.isInteger(devices) || devices < 1 || devices > maxInt) {
    return res.status(400).json({ error: 'Enter valid positive whole numbers for data allowance, duration, and devices.' })
  }

  try {
    const { rows: [plan] } = await query(
      `INSERT INTO plans (slug, name, quota_bytes, duration_days, device_limit, is_published)
       VALUES ($1, $2, $3::bigint * 1000000000, $4, $5, true)
       RETURNING id, slug, name, quota_bytes::text AS "quotaBytes",
                 duration_days AS "durationDays", device_limit AS "devices", is_published AS "isPublished"`,
      [slug, planName, quotaGb, durationDays, devices]
    )
    res.status(201).json({ plan })
  } catch (error) {
    if (error.code === '23505' && error.constraint === 'plans_slug_key') {
      return res.status(409).json({ error: 'A plan with this name already exists.' })
    }
    next(error)
  }
})

export default router
