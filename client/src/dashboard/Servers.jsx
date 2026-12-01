import { useState } from "react"
import Button from "../components/Button.jsx"
import Empty from "../components/Empty.jsx"
import { apiRequest } from "../api.js"
import useFormSubmit from "../hooks/useFormSubmit.js"

export default function Servers({ servers, plans, canManage, onServerSaved }) {
  const [search, setSearch] = useState("")
  const [region, setRegion] = useState("")
  const [editing, setEditing] = useState(null)
  const [notice, setNotice] = useState("")

  const regions = [...new Set(servers.map(server => server.region))].sort()
  const searchTerm = search.toLowerCase()
  const shown = servers.filter(server =>
    (!region || server.region === region) && server.name.toLowerCase().includes(searchTerm)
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
              plans={plans}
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
        <Empty title="No servers to show yet" message={canManage
          ? "Servers appear here once they're added."
          : "There are no servers available for your account."} />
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
                <span className="note">
                  {server.region}
                  {canManage && (server.planId == null
                    ? " · All members"
                    : " · " + (plans.find(plan => plan.id === server.planId)?.name ?? "Assigned plan"))}
                </span>
                {canManage && server.ipAddress && <span className="note"> · {server.ipAddress}</span>}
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

function ServerEditor({ server, plans, onSaved, onCancel }) {
  const { submit, saving, error } = useFormSubmit(async form => {
    const fields = Object.fromEntries(new FormData(form))
    // An empty plan shares the server with all members. An empty address clears
    // the optional IP. The API distinguishes these from omitted PATCH fields.
    fields.planId = fields.planId === "" ? null : Number(fields.planId)
    fields.ipAddress = fields.ipAddress.trim() || null
    const path = server.id ? "/api/admin/servers/" + server.id : "/api/admin/servers"
    const { server: saved } = await apiRequest(path, {
      method: server.id ? "PATCH" : "POST",
      body: fields
    })
    onSaved(saved)
  })

  return (
    <form className="stat" onSubmit={submit} aria-busy={saving}>
      <strong>{server.id ? "Edit server" : "Add server"}</strong>
      {error && <p role="alert">{error}</p>}

      <label htmlFor="server-name">Name</label>
      <input id="server-name" name="name" defaultValue={server.name} maxLength={120} required disabled={saving} />

      <label htmlFor="server-region">Region</label>
      <input id="server-region" name="region" defaultValue={server.region} maxLength={40} required disabled={saving} />

      <label htmlFor="server-ip">IP address</label>
      <input
        id="server-ip"
        name="ipAddress"
        defaultValue={server.ipAddress ?? ""}
        placeholder="192.0.2.10"
        autoComplete="off"
        spellCheck={false}
        disabled={saving}
      />

      <label htmlFor="server-status">Status</label>
      <select id="server-status" name="status" defaultValue={server.status ?? "offline"} disabled={saving}>
        <option value="offline">Offline</option>
        <option value="online">Online</option>
        <option value="maintenance">Maintenance</option>
      </select>

      <label htmlFor="server-plan">Plan access</label>
      <select id="server-plan" name="planId" defaultValue={server.planId ?? ""} disabled={saving}>
        <option value="">All members</option>
        {plans.map(plan => <option key={plan.id} value={plan.id}>{plan.name}</option>)}
      </select>

      <div className="filters">
        <Button type="submit" variant="primary" disabled={saving}>{saving ? "Saving…" : "Save server"}</Button>
        <Button variant="ghost" onClick={onCancel} disabled={saving}>Cancel</Button>
      </div>
    </form>
  )
}
