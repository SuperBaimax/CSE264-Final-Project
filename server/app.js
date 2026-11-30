import 'dotenv/config'
import express from 'express'
import cors from 'cors'
import authRouter from './routes/auth.js'
import dashboardRouter from './routes/dashboard.js'
import adminRouter from './routes/admin.js'

const app = express()
app.set('port', process.env.PORT || 3001)

// Allow the Vite client to send the session cookie on API requests.
app.use(cors({
  origin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  credentials: true
}))
app.use(express.json())

app.get('/', (req, res) => {
  res.send('Welcome to the CSE 264 Final Project API!')
})

app.get('/up', (req, res) => {
  res.json({ status: 'up' })
})

app.use('/api/auth', authRouter)
app.use('/api/dashboard', dashboardRouter)
app.use('/api/admin', adminRouter)

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error)
  if (error.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Request body is not valid JSON.' })
  }
  if (error.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Request body is too large.' })
  }
  console.error('Request failed:', req.method, req.path, error.code || error.name)
  res.status(500).json({ error: 'Something went wrong on the server.' })
})

const server = app.listen(app.get('port'), () => {
  console.log('App is running at http://localhost:%d in %s mode', server.address().port, app.get('env'))
  console.log('Press Ctrl+C to stop')
})
