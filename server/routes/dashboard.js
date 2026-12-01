import { Router } from 'express'
import { pool, query } from '../db/postgres.js'
import { requireAuth } from './auth.js'

const router = Router()
router.use(requireAuth)

router.get('/', async (req, res, next) => {
  try {
    const admin = req.user.role === 'admin'
    const [account, plans, announcements] = await Promise.all([
      query(
        `WITH current_subscription AS (
          SELECT s.id,
                s.plan_id AS "planId",
                p.name AS "planName",
                s.starts_at AS "startsAt",
                s.expires_at AS "expiresAt",
                s.quota_bytes::text AS "quotaBytes",
                CASE
                  WHEN s.starts_at > now() THEN 'scheduled'
                  WHEN s.expires_at <= now() THEN 'expired'
                  ELSE 'active'
                END AS status,
                COALESCE((SELECT sum(u.upload_bytes) + sum(u.download_bytes)
                          FROM usage_records u
                          WHERE u.subscription_id = s.id), 0)::text AS "usedBytes"
         FROM subscriptions s
         JOIN plans p ON p.id = s.plan_id
         WHERE s.user_id = $1 AND s.is_current
        ), available_servers AS (
          SELECT id, name, region, status, plan_id AS "planId",
                 CASE WHEN $2::boolean THEN host(ip_address) END AS "ipAddress"
          FROM servers
          WHERE $2::boolean OR plan_id IS NULL OR plan_id = (
            SELECT "planId" FROM current_subscription WHERE status = 'active'
          )
        )
        SELECT current_subscription.*, directory.servers
        FROM (
          SELECT COALESCE(json_agg(s ORDER BY region, name, id), '[]') AS servers
          FROM available_servers s
        ) AS directory
        LEFT JOIN current_subscription ON true`,
        [req.user.id, admin]
      ),
      query(
        `SELECT id, slug, name, quota_bytes::text AS "quotaBytes",
                duration_days AS "durationDays", device_limit AS "devices", is_published AS "isPublished"
         FROM plans
         WHERE is_published OR $1::boolean
         ORDER BY quota_bytes, id`,
        [admin]
      ),
      query(
        `SELECT id, title, body, published_at AS "date"
         FROM announcements
         WHERE published_at <= now()
         ORDER BY published_at DESC, id DESC`
      )
    ])

    const { servers, ...subscription } = account.rows[0]
    res.json({
      user: req.user,
      subscription: subscription.id ? subscription : null,
      servers,
      plans: plans.rows,
      announcements: announcements.rows
    })
  } catch (error) {
    next(error)
  }
})

router.put('/subscription', async (req, res, next) => {
  if (!req.is('application/json')) {
    return res.status(415).json({ error: 'Send an application/json request.' })
  }
  const { planId } = req.body ?? {}
  if (!Number.isInteger(planId) || planId < 1 || planId > 2147483647) {
    return res.status(400).json({ error: 'Choose a valid plan.' })
  }

  let client
  try {
    client = await pool.connect()
    await client.query('BEGIN')
    // Serialize changes to the same account, including its demo seed.
    const user = await client.query('SELECT id FROM users WHERE id = $1 FOR UPDATE', [req.user.id])
    if (user.rowCount === 0) {
      await client.query('ROLLBACK')
      return res.status(401).json({ error: 'Sign in required.' })
    }
    const { rows: [plan] } = await client.query(
      'SELECT quota_bytes, duration_days FROM plans WHERE id = $1 AND is_published FOR SHARE',
      [planId]
    )
    if (!plan) {
      await client.query('ROLLBACK')
      return res.status(404).json({ error: 'This plan is unavailable.' })
    }

    await client.query(
      `UPDATE subscriptions SET is_current = false
       WHERE user_id = $1 AND is_current AND (plan_id <> $2 OR expires_at <= now())`,
      [req.user.id, planId]
    )
    await client.query(
      `INSERT INTO subscriptions (user_id, plan_id, quota_bytes, starts_at, expires_at)
       SELECT $1, $2, $3, now(), now() + make_interval(days => $4::int)
       WHERE NOT EXISTS (SELECT 1 FROM subscriptions WHERE user_id = $1 AND is_current)`,
      [req.user.id, planId, plan.quota_bytes, plan.duration_days]
    )
    await client.query('COMMIT')
    res.status(204).end()
  } catch (error) {
    if (client) await client.query('ROLLBACK').catch(() => {})
    next(error)
  } finally {
    client?.release()
  }
})

router.get('/usage', async (req, res, next) => {
  const days = req.query.days ?? '7'
  if (days !== '7' && days !== '30') {
    return res.status(400).json({ error: 'Choose a 7-day or 30-day range.' })
  }

  try {
    const { rows: points } = await query(
      `WITH utc_clock AS (
          SELECT (now() AT TIME ZONE 'UTC')::date AS today
        ), daily_usage AS (
          SELECT u.usage_date, sum(u.upload_bytes) AS uploaded, sum(u.download_bytes) AS downloaded
          FROM usage_records u
          JOIN subscriptions s ON s.id = u.subscription_id
          CROSS JOIN utc_clock
          WHERE s.user_id = $1
            AND u.usage_date BETWEEN today - ($2::int - 1) AND today
          GROUP BY u.usage_date
        )
        SELECT to_char(today - offsets.day, 'YYYY-MM-DD') AS date,
               COALESCE(daily_usage.uploaded, 0)::text AS "uploadBytes",
               COALESCE(daily_usage.downloaded, 0)::text AS "downloadBytes"
        FROM utc_clock
        CROSS JOIN generate_series(0, $2::int - 1) AS offsets(day)
        LEFT JOIN daily_usage ON daily_usage.usage_date = today - offsets.day
        ORDER BY offsets.day DESC`,
      [req.user.id, Number(days)]
    )

    res.json({ days: Number(days), points })
  } catch (error) {
    next(error)
  }
})

export default router
