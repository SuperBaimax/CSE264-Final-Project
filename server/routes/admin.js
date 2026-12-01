import { isIP } from 'node:net'
import { Router } from 'express'
import { query } from '../db/postgres.js'
import asyncHandler from './async-handler.js'
import { requireAuth } from './auth.js'

const router = Router()
const maxInt = 2_147_483_647
const statuses = ['online', 'maintenance', 'offline']

// PATCH accepts only these API fields. The SQL column names always come from
// this map, and the values are passed to PostgreSQL as separate parameters.
const serverColumns = { name: 'name', region: 'region', status: 'status', planId: 'plan_id', ipAddress: 'ip_address' }
const serverResult = 'id, name, region, status, plan_id AS "planId", host(ip_address) AS "ipAddress"'

router.use(requireAuth, (req, res, next) => {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Administrator access required.' })
  if (['POST', 'PATCH'].includes(req.method) && !req.is('application/json')) {
    return res.status(415).json({ error: 'Send an application/json request.' })
  }
  next()
})

function positiveInteger(value, max) {
  return Number.isInteger(value) && value > 0 && value <= max
}

function validText(value, max) {
  return typeof value === 'string' && value.length > 0 && value.length <= max && !value.includes('\0')
}

function readServerFields(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null
  const keys = Object.keys(body)
  if (!keys.length || !keys.every(key => Object.hasOwn(serverColumns, key))) return null

  const fields = { ...body }
  for (const key of keys) {
    if (typeof fields[key] === 'string') fields[key] = fields[key].trim()
  }
  const { name, region, status, planId, ipAddress } = fields
  if ('name' in fields && !validText(name, 120)) return null
  if ('region' in fields && !validText(region, 40)) return null
  if ('status' in fields && !statuses.includes(status)) return null
  if (planId != null && !positiveInteger(planId, maxInt)) return null
  if (ipAddress != null && (typeof ipAddress !== 'string' || ipAddress.includes('%') || !isIP(ipAddress))) return null
  return fields
}

router.post('/servers', asyncHandler(async (req, res) => {
  const fields = readServerFields(req.body)
  if (!fields?.name || !fields.region) {
    return res.status(400).json({ error: 'Enter a server name and region. Check the status, plan access, and optional IPv4 or IPv6 address.' })
  }
  const { name, region, status = 'offline', planId = null, ipAddress = null } = fields
  const { rows: [server] } = await query(
    `INSERT INTO servers (name, region, status, plan_id, ip_address)
     VALUES ($1, $2, $3, $4, $5) RETURNING ${serverResult}`,
    [name, region, status, planId, ipAddress]
  )
  res.status(201).json({ server })
}))

router.patch('/servers/:id', asyncHandler(async (req, res) => {
  const id = Number(req.params.id)
  if (!/^[1-9][0-9]*$/.test(req.params.id) || !positiveInteger(id, maxInt)) {
    return res.status(400).json({ error: 'Enter a valid server ID.' })
  }
  const fields = readServerFields(req.body)
  if (!fields) {
    return res.status(400).json({ error: 'Provide a valid name, region, status, plan assignment, or IPv4 or IPv6 address to update.' })
  }

  // $1 identifies the server. Each remaining parameter updates one supplied
  // field. For example, { status: 'online' } produces SET status = $2 with
  // [id, 'online']. Sending null clears plan access or IP, and omitted fields stay put.
  const keys = Object.keys(fields)
  const changes = keys.map((key, index) => `${serverColumns[key]} = $${index + 2}`)
  const { rows: [server] } = await query(
    `UPDATE servers SET ${changes.join(', ')} WHERE id = $1 RETURNING ${serverResult}`,
    [id, ...keys.map(key => fields[key])]
  )
  if (!server) return res.status(404).json({ error: 'Server not found.' })
  res.json({ server })
}))

router.post('/plans', asyncHandler(async (req, res) => {
  const { name, quotaGb, durationDays, devices } = req.body ?? {}
  const planName = typeof name === 'string' ? name.trim() : ''
  if (!validText(planName, 120)) return res.status(400).json({ error: 'Enter a plan name of up to 120 characters.' })
  const slug = planName.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '')
  if (!slug) return res.status(400).json({ error: 'The plan name must contain a letter or number.' })

  // The allowance is stored in a signed BIGINT in bytes. Dates use four-digit years in the UI.
  if (!positiveInteger(quotaGb, 9_223_372_036) || !positiveInteger(durationDays, 365_000) || !positiveInteger(devices, maxInt)) {
    return res.status(400).json({ error: 'Enter valid positive whole numbers for data allowance, duration, and devices.' })
  }
  const { rows: [plan] } = await query(
    `INSERT INTO plans (slug, name, quota_bytes, duration_days, device_limit, is_published)
     VALUES ($1, $2, $3::bigint * 1000000000, $4, $5, true)
     RETURNING id, slug, name, quota_bytes::text AS "quotaBytes",
               duration_days AS "durationDays", device_limit AS devices, is_published AS "isPublished"`,
    [slug, planName, quotaGb, durationDays, devices]
  )
  res.status(201).json({ plan })
}))

// Let the database resolve concurrent edits. Its constraint name identifies the
// conflict even when two valid forms are submitted at the same time.
router.use((error, req, res, next) => {
  switch (error.constraint) {
    case 'plans_slug_key': return res.status(409).json({ error: 'A plan with this name already exists.' })
    case 'servers_region_name_key': return res.status(409).json({ error: 'A server with this name already exists in this region.' })
    case 'servers_plan_id_fkey': return res.status(400).json({ error: 'Choose an existing plan or make the server shared.' })
    default: next(error)
  }
})

export default router
