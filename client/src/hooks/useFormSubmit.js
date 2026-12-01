import { useState } from "react"

// Forms keep their entered values after a failed request. A successful action
// decides when to close its editor, update the dashboard, or dismiss checkout.
export default function useFormSubmit(action) {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")

  async function submit(event) {
    event.preventDefault()
    if (saving) return
    const form = event.currentTarget
    setSaving(true)
    setError("")
    try {
      await action(form)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSaving(false)
    }
  }

  return { submit, saving, error }
}
