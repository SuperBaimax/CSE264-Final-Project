import { useEffect, useState } from "react"
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import Button from "../components/Button.jsx"
import Empty from "../components/Empty.jsx"
import { apiRequest } from "../api.js"

export default function Overview({ user, onSeePlans }) {
  return (
    <>
      <h1>{user?.name ? `Hi, ${user.name}` : "Welcome"}</h1>
      {user?.plan ? (
        <SubscriptionSummary user={user} />
      ) : (
        <Empty title="You don't have a plan yet" message="Choose a plan to see your data allowance and expiration date here.">
          <Button variant="primary" onClick={onSeePlans}>See plans</Button>
        </Empty>
      )}
      <SubscriptionLink />
      <UsageChart />
    </>
  )
}

function SubscriptionLink() {
  const [feedback, setFeedback] = useState("")

  async function copyLink() {
    try {
      await navigator.clipboard.writeText("https://example.invalid/subscription/demo")
      setFeedback("Copied")
    } catch {
      setFeedback("Copy failed. Please try again")
    }
  }

  useEffect(() => {
    if (!feedback) return
    const timeout = setTimeout(() => setFeedback(""), 2500)
    return () => clearTimeout(timeout)
  }, [feedback])

  return (
    <div className="filters" style={{ marginTop: "1rem", alignItems: "center"}}>
      <Button onClick={copyLink} style={{ backgroundColor: "#fff", color: "#000000" }}>
        Copy subscription link
      </Button>
      <span role="status">{feedback}</span>
    </div>
  )
}

// The overview meter counts bytes used in the current subscription. The
// daily chart below also includes traffic from earlier subscriptions.
function SubscriptionSummary({ user }) {
  const hasUsage = user.dataLimitGb > 0 && user.dataUsedGb != null
  const percent = hasUsage ? Math.min(100, Math.round((user.dataUsedGb / user.dataLimitGb) * 100)) : 0

  return (
    <div className="stats">
      <div className="stat">
        <span className="label">Plan</span>
        <span className="value">{user.planName}</span>
      </div>
      <div className="stat">
        <span className="label">Expires</span>
        <span className="value">{user.expiresAt || "Not set"}</span>
        {user.planStatus === "expired" && <span className="note">Expired</span>}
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

    // A range change unmounts this series. Ignore its response if the next range is already open.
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
