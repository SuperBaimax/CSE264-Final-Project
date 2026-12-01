import { useEffect, useState } from 'react'
import LoginPage from './LoginPage.jsx'
import Dashboard from './Dashboard.jsx'
import Button from './components/Button.jsx'
import { apiRequest } from './api.js'

function toGB(bytes) {
  const bytesPerGigabyte = 1_000_000_000
  return Math.round(Number(bytes) / (bytesPerGigabyte / 100)) / 100
}

function dashboardProps({ user, subscription, plans, servers, announcements }) {
  return {
    user: {
      ...user,
      plan: subscription?.planId ?? null,
      planName: subscription?.planName,
      planStatus: subscription?.status,
      expiresAt: subscription?.expiresAt.slice(0, 10),
      dataUsedGb: subscription ? toGB(subscription.usedBytes) : null,
      dataLimitGb: subscription ? toGB(subscription.quotaBytes) : null
    },
    plans: plans.map(plan => ({ ...plan, dataGb: toGB(plan.quotaBytes) })),
    servers,
    announcements: announcements.map(announcement => ({
      ...announcement,
      date: announcement.date.slice(0, 10)
    }))
  }
}

function App() {
  const [session, setSession] = useState({ status: 'loading' })
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [isSigningOut, setIsSigningOut] = useState(false)
  const [signOutError, setSignOutError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller

    apiRequest('/api/dashboard', { signal }).then(data => {
      if (!signal.aborted) setSession({ status: 'ready', data })
    }).catch(error => {
      if (signal.aborted) return
      setSession(error.status === 401
        ? { status: 'signed-out' }
        : { status: 'error', message: error.message })
    })

    return () => controller.abort()
  }, [loadAttempt])

  function loadDashboard() {
    setSession({ status: 'loading' })
    setLoadAttempt(attempt => attempt + 1)
  }

  async function choosePlan(planId) {
    await apiRequest('/api/dashboard/subscription', { method: 'PUT', body: { planId } })
    const data = await apiRequest('/api/dashboard')
    setSession({ status: 'ready', data })
  }

  // Server edits and published plans update the same snapshot used by every
  // tab. Ignore responses that arrive after the account has changed.
  function updateDashboard(change) {
    setSession(current => {
      if (current.status !== 'ready' || current.data.user.id !== session.data.user.id) return current
      return { ...current, data: change(current.data) }
    })
  }

  function keepSavedServer(server) {
    updateDashboard(data => {
      const servers = new Map(data.servers.map(item => [item.id, item]))
      servers.set(server.id, server)
      return { ...data, servers: [...servers.values()] }
    })
  }

  async function createPlan(fields) {
    const { plan } = await apiRequest('/api/admin/plans', { method: 'POST', body: fields })
    updateDashboard(data => ({
      ...data,
      plans: [...data.plans, plan].sort((a, b) => a.quotaBytes - b.quotaBytes || a.id - b.id)
    }))
    return plan
  }

  async function signOut() {
    if (isSigningOut) return

    setIsSigningOut(true)
    setSignOutError('')
    try {
      await apiRequest('/api/auth/logout', { method: 'POST', body: {} })
      setSession({ status: 'signed-out' })
    } catch (error) {
      setSignOutError(error.message)
    } finally {
      setIsSigningOut(false)
    }
  }

  if (session.status === 'signed-out') {
    return <LoginPage onSignIn={loadDashboard} />
  }
  if (session.status === 'loading') {
    return <main className="page"><p role="status">Loading dashboard…</p></main>
  }
  if (session.status === 'error') {
    return (
      <main className="page">
        <div className="card">
          <h1>Couldn't load the dashboard</h1>
          <p role="alert">{session.message}</p>
          <Button type="button" onClick={loadDashboard}>Try again</Button>
        </div>
      </main>
    )
  }

  return (
    <>
      {isSigningOut && <p className="panel" role="status">Signing out…</p>}
      {signOutError && <p className="panel" role="alert">{signOutError}</p>}
      <Dashboard
        {...dashboardProps(session.data)}
        onSignOut={signOut}
        onChoosePlan={choosePlan}
        onCreatePlan={createPlan}
        onServerSaved={keepSavedServer}
      />
    </>
  )
}

export default App
