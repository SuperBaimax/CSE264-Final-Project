import 'dotenv/config'
import pg from 'pg'

// Keep the pool small so the class database account has room for other tools.
const pool = new pg.Pool({
  host: process.env.POSTGRES_HOST,
  port: process.env.POSTGRES_PORT ? Number(process.env.POSTGRES_PORT) : 5432,
  database: process.env.POSTGRES_DBNAME,
  user: process.env.POSTGRES_USERNAME,
  password: process.env.POSTGRES_PASSWORD,
  ssl: {
    rejectUnauthorized: false
  },
  max: 3,
  connectionTimeoutMillis: 10000
})

pool.on('error', (error) => {
  console.error('Idle PostgreSQL connection failed:', error.message)
})

export function query(text, values) {
  return pool.query(text, values)
}

// A transaction uses one connection from start to finish. Dashboard reads use
// a single snapshot so a concurrent plan change cannot mix two sets of permissions.
export async function transaction(work, { readOnly = false } = {}) {
  const client = await pool.connect()
  let connectionError
  try {
    await client.query(readOnly ? 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY' : 'BEGIN')
    const result = await work(client)
    await client.query('COMMIT')
    return result
  } catch (error) {
    try {
      await client.query('ROLLBACK')
    } catch (rollbackError) {
      connectionError = rollbackError // Discard a connection that could not roll back.
    }
    throw error
  } finally {
    client.release(connectionError)
  }
}

export { pool }
