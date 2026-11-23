export default function Button({
  variant = "secondary",
  size = "md",
  block = false,
  type = "button",
  className = "",
  children,
  ...rest
}) {
  const classes = ["btn", `btn-${variant}`, size !== "md" && `btn-${size}`, block && "btn-block", className]
    .filter(Boolean)
    .join(" ");

  return (
    <button type={type} className={classes} {...rest}>
      {children}
    </button>
  );
}
