import { Router } from 'express'
import { query, transaction } from '../db/postgres.js'
import asyncHandler from './async-handler.js'
import { requireAuth } from './auth.js'

const router = Router()
router.use(requireAuth)

// The overview meter counts bytes from the current subscription only. History
// from earlier terms still contributes to the account's daily chart below.
async function currentSubscription(db, userId) {
  const { rows: [subscription] } = await db.query(`
    SELECT s.id, s.plan_id AS "planId", p.name AS "planName", s.starts_at AS "startsAt",
           s.expires_at AS "expiresAt", s.quota_bytes::text AS "quotaBytes",
           CASE WHEN s.starts_at > now() THEN 'scheduled'
                WHEN s.expires_at <= now() THEN 'expired' ELSE 'active' END AS status
    FROM subscriptions s JOIN plans p ON p.id = s.plan_id
    WHERE s.user_id = $1 AND s.is_current`, [userId])
  if (!subscription) return null
  const { rows: [usage] } = await db.query(`
    SELECT COALESCE(sum(upload_bytes) + sum(download_bytes), 0)::text AS "usedBytes"
    FROM usage_records WHERE subscription_id = $1`, [subscription.id])
  return { ...subscription, ...usage }
}

router.get('/', asyncHandler(async (req, res) => {
  const { user } = req
  const admin = user.role === 'admin'
  const data = await transaction(async db => {
    const subscription = await currentSubscription(db, user.id)
    const activePlan = subscription?.status === 'active' ? subscription.planId : null
    const { rows: servers } = await db.query(`
      SELECT id, name, region, status, plan_id AS "planId",
             CASE WHEN $1 THEN host(ip_address) END AS "ipAddress"
      FROM servers WHERE $1 OR plan_id IS NULL OR plan_id = $2
      ORDER BY region, name, id`, [admin, activePlan])
    const { rows: plans } = await db.query(`
      SELECT id, slug, name, quota_bytes::text AS "quotaBytes", duration_days AS "durationDays",
             device_limit AS devices, is_published AS "isPublished"
      FROM plans WHERE is_published OR $1 ORDER BY quota_bytes, id`, [admin])
    const { rows: announcements } = await db.query(`
      SELECT id, title, body, published_at AS date FROM announcements
      WHERE published_at <= now() ORDER BY published_at DESC, id DESC`)
    return { user, subscription, servers, plans, announcements }
  }, { readOnly: true })
  res.json(data)
}))

router.put('/subscription', asyncHandler(async (req, res) => {
  if (!req.is('application/json')) return res.status(415).json({ error: 'Send an application/json request.' })
  const { planId } = req.body ?? {}
  if (!Number.isInteger(planId) || planId < 1 || planId > 2_147_483_647) {
    return res.status(400).json({ error: 'Choose a valid plan.' })
  }

  const userId = req.user.id
  const status = await transaction(async db => {
    // Lock the account before changing its current term. Concurrent requests
    // for the same plan then see the term created by the first request.
    const user = await db.query('SELECT id FROM users WHERE id = $1 FOR UPDATE', [userId])
    if (!user.rowCount) return 401
    const { rows: [plan] } = await db.query(
      'SELECT quota_bytes, duration_days FROM plans WHERE id = $1 AND is_published FOR SHARE', [planId])
    if (!plan) return 404

    const current = await db.query(`
      SELECT id FROM subscriptions
      WHERE user_id = $1 AND is_current AND plan_id = $2 AND expires_at > now()`, [userId, planId])
    if (!current.rowCount) {
      await db.query('UPDATE subscriptions SET is_current = false WHERE user_id = $1 AND is_current', [userId])
      await db.query(`
        INSERT INTO subscriptions (user_id, plan_id, quota_bytes, starts_at, expires_at)
        VALUES ($1, $2, $3, now(), now() + make_interval(days => $4))`, [userId, planId, plan.quota_bytes, plan.duration_days])
    }
    return 204
  })
  if (status === 401) return res.status(status).json({ error: 'Sign in required.' })
  if (status === 404) return res.status(status).json({ error: 'This plan is unavailable.' })
  res.status(204).end()
}))

router.get('/usage', asyncHandler(async (req, res) => {
  const range = req.query.days ?? '7'
  if (range !== '7' && range !== '30') return res.status(400).json({ error: 'Choose a 7-day or 30-day range.' })

  const days = Number(range)
  // Start with every UTC date in the range. The LEFT JOIN keeps quiet days,
  // and the account filter includes both current and historical subscriptions.
  const { rows: points } = await query(`
    WITH dates AS (
      SELECT (now() AT TIME ZONE 'UTC')::date - generate_series(0, $2::int - 1) AS day
    )
    SELECT to_char(d.day, 'YYYY-MM-DD') AS date,
           COALESCE(sum(u.upload_bytes), 0)::text AS "uploadBytes",
           COALESCE(sum(u.download_bytes), 0)::text AS "downloadBytes"
    FROM dates d LEFT JOIN usage_records u ON u.usage_date = d.day
      AND u.subscription_id IN (SELECT id FROM subscriptions WHERE user_id = $1)
    GROUP BY d.day ORDER BY d.day`, [req.user.id, days])
  res.json({ days, points })
}))

export default router
