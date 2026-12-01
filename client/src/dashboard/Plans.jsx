import { useEffect, useRef, useState } from "react"
import Button from "../components/Button.jsx"
import Empty from "../components/Empty.jsx"
import useFormSubmit from "../hooks/useFormSubmit.js"

export default function Plans({ plans, currentPlan, planStatus, onConfirm, onPublish }) {
  const [checkoutPlan, setCheckoutPlan] = useState(null)
  const [adding, setAdding] = useState(false)
  const [notice, setNotice] = useState("")
  const headingRef = useRef(null)

  function startAddingPlan() {
    setNotice("")
    setAdding(true)
  }

  function finishAddingPlan(plan) {
    setNotice(plan.name + " published.")
    setAdding(false)
  }

  function openCheckout(plan) {
    setNotice("")
    setCheckoutPlan(plan)
  }

  function closeCheckout(confirmed) {
    if (confirmed) {
      setNotice(checkoutPlan.name + " activated.")
      // The selected plan's Choose button disappears after activation.
      headingRef.current?.focus()
    }
    setCheckoutPlan(null)
  }

  return (
    <>
      <h1 ref={headingRef} tabIndex={-1}>Plans</h1>
      {onPublish && (
        adding ? (
          <PlanEditor onPublish={onPublish} onSaved={finishAddingPlan} onCancel={() => setAdding(false)} />
        ) : (
          <div className="filters">
            <Button variant="primary" onClick={startAddingPlan}>Add plan</Button>
          </div>
        )
      )}
      {notice && <p role="status">{notice}</p>}
      {plans.length === 0 ? (
        <Empty title="No plans available yet" message="Plans appear here once they're added." />
      ) : (
        <div className="stats">
          {plans.map(plan => {
            const isCurrent = plan.id === currentPlan && planStatus !== "expired"
            const isPremium = plan.slug === "demo-premium" || plan.slug === "premium"
            return (
              <div key={plan.id} className={`stat ${isCurrent ? "current" : ""}`}>
                <span className={`value ${isPremium ? "premium-text" : ""}`}>{plan.name}</span>
                <span className="note">{plan.dataGb} GB · {plan.durationDays} days · {plan.devices} devices</span>
                {isCurrent ? (
                  <span className="label">Your plan</span>
                ) : (
                  <Button
                    variant={isPremium ? "premium" : "secondary"}
                    size="sm"
                    disabled={adding}
                    onClick={() => openCheckout(plan)}
                  >
                    Choose {plan.name}
                  </Button>
                )}
              </div>
            )
          })}
        </div>
      )}
      {checkoutPlan && <PlanCheckout plan={checkoutPlan} onConfirm={onConfirm} onClose={closeCheckout} />}
    </>
  )
}

function PlanEditor({ onPublish, onSaved, onCancel }) {
  const { submit, saving, error } = useFormSubmit(async form => {
    const fields = new FormData(form)
    const plan = await onPublish({
      name: fields.get("name"),
      quotaGb: Number(fields.get("quotaGb")),
      durationDays: Number(fields.get("durationDays")),
      devices: Number(fields.get("devices"))
    })
    onSaved(plan)
  })

  return (
    <form className="stat" onSubmit={submit} aria-busy={saving} style={{ marginBottom: "1rem" }}>
      <strong>Add plan</strong>
      {error && <p role="alert">{error}</p>}
      <label htmlFor="plan-name">Plan name</label>
      <input id="plan-name" name="name" maxLength={120} required disabled={saving} />
      <label htmlFor="plan-quota">Data allowance (GB)</label>
      <input id="plan-quota" name="quotaGb" type="number" min={1} max={9_223_372_036} required disabled={saving} />
      <label htmlFor="plan-duration">Duration (days)</label>
      <input id="plan-duration" name="durationDays" type="number" min={1} max={365_000} required disabled={saving} />
      <label htmlFor="plan-devices">Device limit</label>
      <input id="plan-devices" name="devices" type="number" min={1} max={2_147_483_647} required disabled={saving} />
      <div className="filters">
        <Button type="submit" variant="primary" disabled={saving}>{saving ? "Publishing…" : "Publish plan"}</Button>
        <Button variant="ghost" onClick={onCancel} disabled={saving}>Cancel</Button>
      </div>
    </form>
  )
}

function PlanCheckout({ plan, onConfirm, onClose }) {
  const dialogRef = useRef(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog.open) dialog.showModal()
  }, [])

  function close(confirmed) {
    dialogRef.current.close()
    onClose(confirmed)
  }

  // Opening or canceling checkout never writes a subscription. Close the
  // dialog only after the server confirms and App reloads the account data.
  const { submit, saving, error } = useFormSubmit(async () => {
    await onConfirm(plan.id)
    close(true)
  })

  function cancel(event) {
    event.preventDefault()
    if (!saving) close(false)
  }

  return (
    <dialog
      ref={dialogRef}
      className="card"
      style={{ maxWidth: "calc(100% - 2rem)", color: "var(--text)", boxShadow: "0 18px 60px #0009" }}
      aria-labelledby="plan-checkout-title"
      aria-describedby="plan-checkout-description"
      onCancel={cancel}
    >
      <h2 id="plan-checkout-title" style={{ marginTop: 0 }}>Demo checkout</h2>
      <div className="stat">
        <strong>{plan.name}</strong>
        <span className="note">{plan.dataGb} GB · {plan.durationDays} days · {plan.devices} devices</span>
        <span>Demo total <strong>$0.00</strong></span>
      </div>
      <p id="plan-checkout-description" className="note">Confirm to start a new subscription term. No payment is collected.</p>
      <form onSubmit={submit} aria-busy={saving}>
        {error && <p role="alert">{error}</p>}
        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "flex-end", gap: ".5rem" }}>
          <Button variant="ghost" onClick={() => close(false)} disabled={saving}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={saving}>
            {saving ? "Confirming…" : "Confirm"}
          </Button>
        </div>
      </form>
    </dialog>
  )
}
