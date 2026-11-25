// Run from the server directory with the project's .env: node db/setup.js
import { readFile } from 'node:fs/promises'
import { pool } from './postgres.js'

try {
  const sql = await readFile(new URL('./schema.sql', import.meta.url), 'utf8')
  await pool.query(sql)
  console.log('Created the project tables in PostgreSQL.')
} catch (error) {
  console.error('Database setup failed:', error.message)
  if (error.code === '42P07') {
    console.error('A table or index already exists. Check the target schema before rerunning setup.')
  }
  process.exitCode = 1
} finally {
  await pool.end()
}
