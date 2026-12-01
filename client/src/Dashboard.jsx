import { useState } from "react"
import Button from "./components/Button.jsx"
import Empty from "./components/Empty.jsx"
import Overview from "./dashboard/Overview.jsx"
import Plans from "./dashboard/Plans.jsx"
import Servers from "./dashboard/Servers.jsx"

const TABS = ["Overview", "Servers", "Plans", "Announcements"]

// App owns the server response. Changing tabs only changes which view renders.
export default function Dashboard({ user = null, servers = [], plans = [], announcements = [], onSignOut, onChoosePlan, onCreatePlan, onServerSaved }) {
  const [tab, setTab] = useState("Overview")
  const canManage = user?.role === "admin"

  return (
    <div className="dashboard">
      <header className="topbar">
        <strong>Dashboard</strong>
        <Button variant="ghost" size="sm" onClick={onSignOut}>Sign out</Button>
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
          <Servers servers={servers} plans={plans} canManage={canManage} onServerSaved={onServerSaved} />
        )}
        {tab === "Plans" && (
          <Plans
            plans={plans.filter(plan => plan.isPublished)}
            currentPlan={user?.plan}
            planStatus={user?.planStatus}
            onConfirm={onChoosePlan}
            onPublish={canManage ? onCreatePlan : null}
          />
        )}
        {tab === "Announcements" && <Announcements announcements={announcements} />}
      </main>
    </div>
  )
}

function Announcements({ announcements }) {
  return (
    <>
      <h1>Announcements</h1>
      {announcements.length === 0 ? (
        <Empty title="No announcements yet" message="Service updates will show up here." />
      ) : (
        <ul className="list">
          {announcements.map((announcement) => (
            <li key={announcement.id} className="announcement">
              <div>
                <strong>{announcement.title}</strong>
                <p>{announcement.body}</p>
              </div>
              <span className="note">{announcement.date}</span>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
