// From server/: node db/seed-demo.js <subscriber-email> <admin-email>
// Both accounts must already exist. All demo changes commit together.
import { pool, transaction } from './postgres.js'

async function seedCatalog(db) {
  // A rerun fills missing demo entries while preserving edits made in the UI.
  await db.query(`
    INSERT INTO plans (slug, name, quota_bytes, duration_days, device_limit, is_published)
    VALUES ('demo-basic', 'Demo Basic', 100000000000, 30, 2, true),
           ('demo-premium', 'Demo Premium', 250000000000, 30, 5, true)
    ON CONFLICT (slug) DO NOTHING`)
  await db.query(`
    INSERT INTO servers (name, region, status, plan_id)
    VALUES ('Demo Tokyo', 'JP', 'online', NULL),
           ('Demo Singapore', 'SG', 'online', NULL),
           ('Demo New York', 'US', 'maintenance', (SELECT id FROM plans WHERE slug = 'demo-premium'))
    ON CONFLICT (region, name) DO NOTHING`)

  // Announcements have no unique title. Hold the lock until commit so two
  // concurrent seed runs see each other's welcome message before inserting.
  await db.query('LOCK TABLE announcements IN SHARE ROW EXCLUSIVE MODE')
  await db.query(
    `INSERT INTO announcements (title, body, published_at)
     SELECT $1, $2, now()
     WHERE NOT EXISTS (SELECT 1 FROM announcements WHERE title = $1 AND body = $2)`,
    ['Welcome to the demo dashboard', 'The nodes and traffic figures are sample data for the class presentation.']
  )
}

async function seedSubscription(db, userId) {
  const { rows: [plan] } = await db.query("SELECT id, duration_days, quota_bytes FROM plans WHERE slug = 'demo-basic'")
  // Include today and at most 13 earlier UTC dates. Short plans start late
  // enough that the demo subscriber still has access today.
  const daysAgo = Math.min(13, plan.duration_days - 1)
  await db.query("SET LOCAL TIME ZONE 'UTC'")
  const { rows: [subscription] } = await db.query(`
    INSERT INTO subscriptions (user_id, plan_id, quota_bytes, starts_at, expires_at)
    VALUES ($1, $2, $3, CURRENT_DATE - $4::int, CURRENT_DATE + $5::int)
    ON CONFLICT (user_id) WHERE is_current DO NOTHING
    RETURNING id`, [userId, plan.id, plan.quota_bytes, daysAgo, plan.duration_days - daysAgo])
  if (!subscription) return false

  // For a new subscription, generate one daily total per chart point. The
  // repeating pattern makes the demo reproducible and gives both lines variation.
  await db.query(`
    INSERT INTO usage_records (subscription_id, usage_date, upload_bytes, download_bytes)
    SELECT $1, CURRENT_DATE - $2::int + day,
           ($3::bigint / 1000) * (1 + day % 3),
           ($3::bigint / 100) * (1 + (day * 7) % 4)
    FROM generate_series(0, $2::int) AS day`, [subscription.id, daysAgo, plan.quota_bytes])
  return true
}

try {
  const emails = process.argv.slice(2).map(email => email.trim().toLowerCase())
  if (emails.length !== 2 || emails.includes('') || emails[0] === emails[1]) {
    throw new Error('Usage: node db/seed-demo.js <subscriber-email> <admin-email>. Use two different accounts.')
  }

  const created = await transaction(async db => {
    // The plan-selection endpoint locks the same user row. Taking these locks
    // in ID order also gives simultaneous seed runs a consistent lock order.
    const { rows } = await db.query(`
      SELECT id, email, role FROM users
      WHERE email IN ($1, $2) ORDER BY id FOR UPDATE`, emails)
    const subscriber = rows.find(user => user.email === emails[0])
    const admin = rows.find(user => user.email === emails[1])
    if (!subscriber || !admin) throw new Error('Register both demo accounts before seeding.')
    if (subscriber.role !== 'user') throw new Error('The demo subscriber must be an ordinary user.')

    await seedCatalog(db)
    await db.query("UPDATE users SET role = 'admin' WHERE id = $1", [admin.id])
    return seedSubscription(db, subscriber.id)
  })
  console.log('Seeded the demo catalog and granted the demo administrator role.')
  if (created) console.log('Created a demo subscription with sample traffic.')
  else console.log('The subscriber already has a current subscription. Its usage was retained.')
} catch (error) {
  console.error('Demo setup failed:', error.message)
  process.exitCode = 1
} finally {
  await pool.end()
}
