// Run from the server directory for an existing database: node db/migrate-server-ip.js
import { pool } from './postgres.js'

try {
  await pool.query(`
    ALTER TABLE servers
    ADD COLUMN IF NOT EXISTS ip_address INET CONSTRAINT servers_ip_address_host
    CHECK (masklen(ip_address) = CASE family(ip_address) WHEN 4 THEN 32 ELSE 128 END)
  `)
  console.log('Server IP addresses are ready.')
} catch (error) {
  console.error('Server IP migration failed:', error.message)
  process.exitCode = 1
} finally {
  await pool.end()
}
