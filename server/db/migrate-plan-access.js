// Run once for an existing project database: node db/migrate-plan-access.js
import { pool } from './postgres.js'

try {
  await pool.query(`
    DO $migration$
    BEGIN
      LOCK TABLE servers IN ACCESS EXCLUSIVE MODE;
      IF NOT EXISTS (
        SELECT 1 FROM pg_attribute
        WHERE attrelid = 'servers'::regclass AND attname = 'plan_id' AND NOT attisdropped
      ) THEN
        ALTER TABLE servers ADD COLUMN plan_id INTEGER REFERENCES plans (id);

        UPDATE servers AS s
        SET plan_id = p.id
        FROM plans AS p
        WHERE s.name = 'Demo New York' AND s.region = 'US' AND p.slug = 'demo-premium';
      END IF;
    END;
    $migration$;
  `)
  console.log('Server plan access is ready.')
} catch (error) {
  console.error('Plan access migration failed:', error.message)
  process.exitCode = 1
} finally {
  await pool.end()
}
