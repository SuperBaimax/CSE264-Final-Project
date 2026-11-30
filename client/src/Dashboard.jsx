import { useEffect, useState } from "react"
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import Button from "./components/Button.jsx"
import { apiRequest } from "./api.js"

const TABS = ["Overview", "Servers", "Plans", "Announcements"]

/**
 *   user:          { name, role, plan, expiresAt, dataUsedGb, dataLimitGb }   plan can be null
 *   servers:       [{ id, name, region, status }]
 *   plans:         [{ id, name, dataGb, durationDays, devices }]
 *   announcements: [{ id, title, body, date }]
 */
export default function Dashboard({ user = null, servers = [], plans = [], announcements = [], onSignOut }) {
  const [tab, setTab] = useState("Overview")
  const [savedServers, setSavedServers] = useState([])
  const serversById = new Map([...servers, ...savedServers].map(server => [server.id, server]))
  const serverList = [...serversById.values()]

  function keepSavedServer(server) {
    setSavedServers(previous => [...previous.filter(item => item.id !== server.id), server])
  }

  return (
    <div className="dashboard">
      <header className="topbar">
        <strong>Dashboard</strong>
        <Button variant="ghost" size="sm" onClick={onSignOut}>Sign out</Button>
        {/*We need to end session here i think*/}
      </header>

      <nav className="tabs dash-tabs">
        {TABS.map((name) => (
          <Button
            key={name}
            variant={tab === name ? "primary" : "ghost"}
            onClick={() => setTab(name)}
          >
            {name}
          </Button>
        ))}
      </nav>

      <main className="panel">
        {tab === "Overview" && <Overview user={user} onSeePlans={() => setTab("Plans")} />}
        {tab === "Servers" && (
          <Servers servers={serverList} canManage={user?.role === "admin"} onServerSaved={keepSavedServer} />
        )}
        {tab === "Plans" && <Plans plans={plans} currentPlan={user?.plan} />}
        {tab === "Announcements" && <Announcements announcements={announcements} />}
      </main>
    </div>
  )
}

function Empty({ title, children }) {
  return (
    <div className="empty">
      <strong>{title}</strong>
      {children}
    </div>
  )
}
function Overview({ user, onSeePlans }) {
  const greeting = user?.name ? `Hi, ${user.name}` : "Welcome"

  if (!user?.plan) {
    return (
      <>
        <h1>{greeting}</h1>
        <Empty title="You don't have a plan yet">
          <p>Once a plan is assigned to your account, your data allowance and expiration date show up here.</p>
          <Button variant="primary" onClick={onSeePlans}>See plans</Button>
        </Empty>
        <UsageChart />
      </>
    )
  }

  const hasUsage = user.dataLimitGb > 0 && user.dataUsedGb != null
  const percent = hasUsage ? Math.min(100, Math.round((user.dataUsedGb / user.dataLimitGb) * 100)) : 0

  return (
    <>
      <h1>{greeting}</h1>
      <div className="stats">
        <div className="stat">
          <span className="label">Plan</span>
          <span className={`value ${user.plan === "premium" ? "premium-text" : ""}`}>
            {user.plan === "premium" ? "Premium" : "Basic"}
          </span>
        </div>
        <div className="stat">
          <span className="label">Expires</span>
          <span className="value">{user.expiresAt || "Not set"}</span>
        </div>
        <div className="stat">
          <span className="label">Data used</span>
          {hasUsage ? (
            <>
              <span className="value">{user.dataUsedGb} / {user.dataLimitGb} GB</span>
              <div className="meter"><span style={{ width: `${percent}%` }} /></div>
            </>
          ) : (
            <span className="value">No usage yet</span>
          )}
        </div>
      </div>
      <UsageChart />
    </>
  )
}

function UsageChart() {
  const [days, setDays] = useState(7)

  return (
    <section className="stat" aria-labelledby="usage-heading" style={{ marginTop: "1rem", minWidth: 0 }}>
      <h2 id="usage-heading" style={{ margin: 0 }}>Daily traffic</h2>
      <p className="note" style={{ margin: 0 }}>Demo usage in GB, grouped by UTC date.</p>
      <div className="filters" role="group" aria-label="Traffic date range">
        {[7, 30].map(range => (
          <Button
            key={range}
            variant={days === range ? "primary" : "secondary"}
            size="sm"
            aria-pressed={days === range}
            onClick={() => setDays(range)}
          >
            {range} days
          </Button>
        ))}
      </div>
      <UsageSeries key={days} days={days} />
    </section>
  )
}

const gigabyteFormat = new Intl.NumberFormat("en", { maximumFractionDigits: 3 })

function UsageSeries({ days }) {
  const [result, setResult] = useState(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller

    apiRequest("/api/dashboard/usage?days=" + days, { signal })
      .then(({ points }) => {
        if (signal.aborted) return
        const data = points.map(point => ({
          date: point.date,
          upload: Number(point.uploadBytes) / 1_000_000_000,
          download: Number(point.downloadBytes) / 1_000_000_000
        }))
        setResult({ data })
      })
      .catch(error => {
        if (!signal.aborted) setResult({ error: error.message })
      })

    return () => controller.abort()
  }, [days, attempt])

  if (!result) return <p role="status">Loading traffic…</p>

  if (result.error) {
    return (
      <div>
        <p role="alert">Couldn't load traffic. {result.error}</p>
        <Button size="sm" onClick={() => {
          setResult(null)
          setAttempt(previous => previous + 1)
        }}>
          Retry traffic
        </Button>
      </div>
    )
  }

  if (!result.data.some(point => point.upload > 0 || point.download > 0)) {
    return <p role="status">No traffic recorded in this range.</p>
  }

  return (
    <div style={{ minWidth: 0 }}>
      <ResponsiveContainer width="100%" height={260}>
        <LineChart data={result.data} accessibilityLayer title="Daily upload and download in GB">
          <CartesianGrid stroke="var(--border)" vertical={false} />
          <XAxis dataKey="date" tickFormatter={date => date.slice(5)} tick={{ fill: "var(--muted)", fontSize: 11 }} minTickGap={14} />
          <YAxis domain={[0, "auto"]} tickFormatter={value => gigabyteFormat.format(value)} tick={{ fill: "var(--muted)", fontSize: 11 }} width={44} />
          <Tooltip
            formatter={value => gigabyteFormat.format(value) + " GB"}
            contentStyle={{ background: "var(--bg)", borderColor: "var(--border)", borderRadius: "var(--radius)" }}
            labelStyle={{ color: "var(--text)" }}
          />
          <Legend />
          <Line dataKey="download" name="Download" stroke="var(--premium)" strokeWidth={2.5} dot={false} isAnimationActive={false} />
          <Line dataKey="upload" name="Upload" stroke="#7dd3fc" strokeWidth={2.5} strokeDasharray="5 3" dot={false} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}

function Servers({ servers, canManage, onServerSaved }) {
  const [search, setSearch] = useState("")
  const [region, setRegion] = useState("")
  const [editing, setEditing] = useState(null)
  const [notice, setNotice] = useState("")

  const regions = [...new Set(servers.map(server => server.region))].sort()
  const shown = servers.filter(server =>
    (!region || server.region === region) && server.name.toLowerCase().includes(search.toLowerCase())
  )

  function openEditor(server) {
    setNotice("")
    setEditing(server)
  }

  function finishEditing(server) {
    onServerSaved(server)
    setEditing(null)
    setSearch("")
    setRegion("")
    setNotice(server.name + " saved.")
  }

  return (
    <>
      <h1>Servers</h1>
      {canManage && (
        <div>
          {editing ? (
            <ServerEditor
              key={editing.id ?? "new"}
              server={editing}
              onSaved={finishEditing}
              onCancel={() => setEditing(null)}
            />
          ) : (
            <div className="filters">
              <Button variant="primary" onClick={() => openEditor({})}>Add server</Button>
            </div>
          )}
          {notice && <p role="status">{notice}</p>}
        </div>
      )}

      {servers.length > 0 && (
        <div className="filters">
          <input
            placeholder="Search servers"
            value={search}
            onChange={event => setSearch(event.target.value)}
            aria-label="Search servers"
          />
          <select value={region} onChange={event => setRegion(event.target.value)} aria-label="Region">
            <option value="">All regions</option>
            {regions.map(name => <option key={name}>{name}</option>)}
          </select>
        </div>
      )}

      {servers.length === 0 && (
        <Empty title="No servers to show yet">
          <p>Servers appear here once they're added.</p>
        </Empty>
      )}
      {servers.length > 0 && shown.length === 0 && (
        <p className="note">No servers match. Try another search or region.</p>
      )}
      {shown.length > 0 && (
        <ul className="list">
          {shown.map(server => (
            <li key={server.id}>
              <div>
                <strong>{server.name}</strong>
                <span className="note">{server.region}</span>
              </div>
              <span className={"status " + server.status}>{server.status}</span>
              {canManage && (
                <Button
                  size="sm"
                  aria-label={"Edit " + server.name}
                  disabled={editing !== null}
                  onClick={() => openEditor(server)}
                >
                  Edit
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

function ServerEditor({ server, onSaved, onCancel }) {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")

  async function save(event) {
    event.preventDefault()
    if (saving) return

    const fields = Object.fromEntries(new FormData(event.currentTarget))
    setSaving(true)
    setError("")
    try {
      const path = server.id ? "/api/admin/servers/" + server.id : "/api/admin/servers"
      const response = await apiRequest(path, {
        method: server.id ? "PATCH" : "POST",
        body: fields
      })
      onSaved(response.server)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className="stat" onSubmit={save} aria-busy={saving}>
      <strong>{server.id ? "Edit server" : "Add server"}</strong>
      {error && <p role="alert">{error}</p>}

      <label htmlFor="server-name">Name</label>
      <input id="server-name" name="name" defaultValue={server.name} maxLength={120} required disabled={saving} />

      <label htmlFor="server-region">Region</label>
      <input id="server-region" name="region" defaultValue={server.region} maxLength={40} required disabled={saving} />

      <label htmlFor="server-status">Status</label>
      <select id="server-status" name="status" defaultValue={server.status ?? "offline"} disabled={saving}>
        <option value="offline">Offline</option>
        <option value="online">Online</option>
        <option value="maintenance">Maintenance</option>
      </select>

      <div className="filters">
        <Button type="submit" variant="primary" disabled={saving}>{saving ? "Saving…" : "Save server"}</Button>
        <Button variant="ghost" onClick={onCancel} disabled={saving}>Cancel</Button>
      </div>
    </form>
  )
}

//Choose doesnt do anythin yet probably for admin or make it senda  request 
function Plans({ plans, currentPlan }) {
  return (
    <>
      <h1>Plans</h1>
      {plans.length === 0 ? (
        <Empty title="No plans available yet">
          <p>Plans appear here once they're added.</p>
        </Empty>
      ) : (
        <div className="stats">
          {plans.map((p) => (
            <div key={p.id} className={`stat ${p.id === currentPlan ? "current" : ""}`}>
              <span className={`value ${p.id === "premium" ? "premium-text" : ""}`}>{p.name}</span>
              <span className="note">{p.dataGb} GB · {p.durationDays} days · {p.devices} devices</span>
              {p.id === currentPlan
                ? <span className="label">Your plan</span>
                : <Button variant={p.id === "premium" ? "premium" : "secondary"} size="sm">Choose {p.name}</Button>}
            </div>
          ))}
        </div>
      )}
    </>
  )
}

function Announcements({ announcements }) {
  return (
    <>
      <h1>Announcements</h1>
      {announcements.length === 0 ? (
        <Empty title="No announcements yet">
          <p>Service updates will show up here.</p>
        </Empty>
      ) : (
        <ul className="list">
          {announcements.map((a) => (
            <li key={a.id} className="announcement">
              <div>
                <strong>{a.title}</strong>
                <p>{a.body}</p>
              </div>
              <span className="note">{a.date}</span>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
