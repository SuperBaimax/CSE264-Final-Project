import { Router } from 'express'
import { query } from '../db/postgres.js'
import { requireAuth } from './auth.js'

const router = Router()
const serverFields = new Set(['name', 'region', 'status'])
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
  return next(error)
}

router.post('/servers', async (req, res, next) => {
  const fields = readServerFields(req.body)
  if (!fields?.name || !fields.region) {
    return res.status(400).json({ error: 'Enter a server name and region with a valid status if provided.' })
  }

  try {
    const { rows: [server] } = await query(
      'INSERT INTO servers (name, region, status) VALUES ($1, $2, $3) RETURNING id, name, region, status',
      [fields.name, fields.region, fields.status ?? 'offline']
    )
    res.status(201).json({ server })
  } catch (error) {
    handleWriteError(error, res, next)
  }
})

router.patch('/servers/:id', async (req, res, next) => {
  const id = Number(req.params.id)
  if (!/^[1-9][0-9]*$/.test(req.params.id) || id > 2147483647) {
    return res.status(400).json({ error: 'Enter a valid server ID.' })
  }
  const fields = readServerFields(req.body)
  if (!fields) {
    return res.status(400).json({ error: 'Provide a valid name, region, or status to update.' })
  }

  try {
    const { rows: [server] } = await query(
      `UPDATE servers
       SET name = COALESCE($1, name),
           region = COALESCE($2, region),
           status = COALESCE($3, status)
       WHERE id = $4
       RETURNING id, name, region, status`,
      [fields.name ?? null, fields.region ?? null, fields.status ?? null, id]
    )
    if (!server) return res.status(404).json({ error: 'Server not found.' })
    res.json({ server })
  } catch (error) {
    handleWriteError(error, res, next)
  }
})

export default router
