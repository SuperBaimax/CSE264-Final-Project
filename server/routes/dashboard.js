import { Router } from 'express'
import { query } from '../db/postgres.js'
import { requireAuth } from './auth.js'

const router = Router()
router.use(requireAuth)

router.get('/', async (req, res, next) => {
  try {
    const [subscriptions, servers, plans, announcements] = await Promise.all([
      query(
        `SELECT s.id,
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
         WHERE s.user_id = $1 AND s.is_current`,
        [req.user.id]
      ),
      query('SELECT id, name, region, status FROM servers ORDER BY region, name, id'),
      query(
        `SELECT id, slug, name, quota_bytes::text AS "quotaBytes",
                duration_days AS "durationDays", device_limit AS "devices"
         FROM plans
         WHERE is_published
         ORDER BY quota_bytes, id`
      ),
      query(
        `SELECT id, title, body, published_at AS "date"
         FROM announcements
         WHERE published_at <= now()
         ORDER BY published_at DESC, id DESC`
      )
    ])

    res.json({
      user: req.user,
      subscription: subscriptions.rows[0] ?? null,
      servers: servers.rows,
      plans: plans.rows,
      announcements: announcements.rows
    })
  } catch (error) {
    next(error)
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
