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

export { pool }
