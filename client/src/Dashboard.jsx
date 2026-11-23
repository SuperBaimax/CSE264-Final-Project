import { useState } from "react"
import Button from "./components/Button.jsx"

const TABS = ["Overview", "Servers", "Plans", "Announcements"]

/**
 *   user:          { name, plan, expiresAt, dataUsedGb, dataLimitGb }   plan can be null
 *   servers:       [{ id, name, region, status }]
 *   plans:         [{ id, name, dataGb, durationDays, devices }]
 *   announcements: [{ id, title, body, date }]
 */
export default function Dashboard({ user = null, servers = [], plans = [], announcements = [], onSignOut }) {
  const [tab, setTab] = useState("Overview")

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
        {tab === "Servers" && <Servers servers={servers} />}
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
//missing the recharts not rlly sure how to use ill look into it later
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
      <p className="note">Usage figures are demonstration data.</p>
    </>
  )
}

function Servers({ servers }) {
  const [search, setSearch] = useState("")
  const [region, setRegion] = useState("All")

  if (servers.length === 0) {
    return (
      <>
        <h1>Servers</h1>
        <Empty title="No servers to show yet">
          <p>Servers appear here once they're added.</p>
        </Empty>
      </>
    )
  }

  const regions = ["All", ...new Set(servers.map((s) => s.region))]
  const shown = servers.filter(
    (s) =>
      (region === "All" || s.region === region) &&
      s.name.toLowerCase().includes(search.toLowerCase())
  )

  return (
    <>
      <h1>Servers</h1>
      <div className="filters">
        <input
          placeholder="Search servers"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label="Search servers"
        />
        <select value={region} onChange={(e) => setRegion(e.target.value)} aria-label="Region">
          {regions.map((r) => <option key={r}>{r}</option>)}
        </select>
      </div>

      {shown.length === 0 ? (
        <p className="note">No servers match. Try another search or region.</p>
      ) : (
        <ul className="list">
          {shown.map((s) => (
            <li key={s.id}>
              <div>
                <strong>{s.name}</strong>
                <span className="note">{s.region}</span>
              </div>
              <span className={`status ${s.status}`}>{s.status}</span>
            </li>
          ))}
        </ul>
      )}
    </>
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
