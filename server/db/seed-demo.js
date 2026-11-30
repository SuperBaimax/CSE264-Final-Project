// Register two demo accounts before running this script from server/.
// node db/seed-demo.js <subscriber-email> <admin-email>
import { pool } from './postgres.js'

async function seedDemo(client, subscriberEmail, adminEmail) {
  const { rows: users } = await client.query(
    'SELECT id, email, role FROM users WHERE email IN ($1, $2) ORDER BY id FOR UPDATE',
    [subscriberEmail, adminEmail]
  )
  const subscriber = users.find(user => user.email === subscriberEmail)
  const admin = users.find(user => user.email === adminEmail)

  if (!subscriber || !admin) throw new Error('Register both demo accounts before seeding.')
  if (subscriber.role !== 'user') throw new Error('The demo subscriber must be an ordinary user.')

  await client.query(
    `INSERT INTO plans (slug, name, quota_bytes, duration_days, device_limit, is_published)
     VALUES ('demo-basic', 'Demo Basic', 100000000000, 30, 2, true),
            ('demo-premium', 'Demo Premium', 250000000000, 30, 5, true)
     ON CONFLICT (slug) DO NOTHING`
  )
  await client.query(
    `INSERT INTO servers (name, region, status, plan_id)
     VALUES ('Demo Tokyo', 'JP', 'online', NULL),
            ('Demo Singapore', 'SG', 'online', NULL),
            ('Demo New York', 'US', 'maintenance', (SELECT id FROM plans WHERE slug = 'demo-premium'))
     ON CONFLICT (region, name) DO NOTHING`
  )

  // Serialize this insertion with another seed run for the same schema.
  await client.query("SELECT pg_advisory_xact_lock('announcements'::regclass::oid::bigint)")
  await client.query(
    `INSERT INTO announcements (title, body, published_at)
     SELECT $1, $2, now()
     WHERE NOT EXISTS (SELECT 1 FROM announcements WHERE title = $1 AND body = $2)`,
    ['Welcome to the demo dashboard', 'The nodes and traffic figures are sample data for the class presentation.']
  )

  // Backdate the demo subscription to populate the usage history.
  const { rows: [subscription] } = await client.query(
    `WITH demo AS (
       SELECT id, quota_bytes, duration_days,
              (now() AT TIME ZONE 'UTC')::date - LEAST(duration_days - 1, 13) AS start_day
       FROM plans
       WHERE slug = 'demo-basic'
     )
     INSERT INTO subscriptions (user_id, plan_id, quota_bytes, starts_at, expires_at)
     SELECT $1, id, quota_bytes, start_day::timestamp AT TIME ZONE 'UTC',
            (start_day + duration_days)::timestamp AT TIME ZONE 'UTC'
     FROM demo
     ON CONFLICT (user_id) WHERE is_current DO NOTHING
     RETURNING id`,
    [subscriber.id]
  )

  if (subscription) {
    await client.query(
      `INSERT INTO usage_records (subscription_id, usage_date, upload_bytes, download_bytes)
       SELECT s.id, (s.starts_at AT TIME ZONE 'UTC')::date + days.day_index,
              (s.quota_bytes / 1000) * (1 + days.day_index % 3),
              (s.quota_bytes / 100) * (1 + (days.day_index * 7) % 4)
       FROM subscriptions s
       CROSS JOIN generate_series(0,
         (now() AT TIME ZONE 'UTC')::date - (s.starts_at AT TIME ZONE 'UTC')::date
       ) AS days(day_index)
       WHERE s.id = $1`,
      [subscription.id]
    )
  }

  await client.query("UPDATE users SET role = 'admin' WHERE id = $1", [admin.id])
  return Boolean(subscription)
}

try {
  const emails = process.argv.slice(2).map(email => email.trim().toLowerCase())
  if (emails.length !== 2 || emails.some(email => !email) || emails[0] === emails[1]) {
    throw new Error('Usage: node db/seed-demo.js <subscriber-email> <admin-email>. Use two different accounts.')
  }

  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const createdSubscription = await seedDemo(client, ...emails)
    await client.query('COMMIT')
    console.log('Seeded the demo catalog and granted the demo administrator role.')
    if (createdSubscription) console.log('Created a demo subscription with sample traffic.')
    else console.log('The subscriber already has a current subscription. Its usage was retained.')
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
} catch (error) {
  console.error('Demo setup failed:', error.message)
  process.exitCode = 1
} finally {
  await pool.end()
}
