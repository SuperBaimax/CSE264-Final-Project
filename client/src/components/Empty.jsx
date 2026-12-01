export default function Empty({ title, message, children }) {
  return (
    <div className="empty">
      <strong>{title}</strong>
      <p>{message}</p>
      {children}
    </div>
  )
}
