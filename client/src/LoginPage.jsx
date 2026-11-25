import { useState } from "react";
import Button from "./components/Button.jsx";
import { apiRequest } from "./api.js";

export default function LoginPage({ onSignIn = () => {} }) {
  const [mode, setMode] = useState("signin");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [registeredEmail, setRegisteredEmail] = useState("");
  const [showRegistrationNotice, setShowRegistrationNotice] = useState(false);
  const isRegistering = mode === "register";

  function changeMode(nextMode) {
    if (nextMode === mode) return;
    setMode(nextMode);
    setError("");
    setShowRegistrationNotice(false);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (isSubmitting) return;

    const { name, email, password } = Object.fromEntries(new FormData(event.currentTarget));
    setIsSubmitting(true);
    setError("");
    setShowRegistrationNotice(false);

    try {
      const { user } = await apiRequest(isRegistering ? "/api/auth/register" : "/api/auth/login", {
        method: "POST",
        body: isRegistering ? { name, email, password } : { email, password },
      });

      if (isRegistering) {
        setRegisteredEmail(user.email);
        setShowRegistrationNotice(true);
        setMode("signin");
      } else {
        onSignIn(user);
      }
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="page">
      <div className="card">
        <div className="tabs">
          <Button
            variant={isRegistering ? "ghost" : "primary"}
            block
            aria-pressed={!isRegistering}
            disabled={isSubmitting}
            onClick={() => changeMode("signin")}
          >
            Sign in
          </Button>
          <Button
            variant={isRegistering ? "primary" : "ghost"}
            block
            aria-pressed={isRegistering}
            disabled={isSubmitting}
            onClick={() => changeMode("register")}
          >
            Create account
          </Button>
        </div>

        <form key={mode} onSubmit={handleSubmit} aria-busy={isSubmitting}>
          <h1>{isRegistering ? "Create your account" : "Welcome back"}</h1>
          {showRegistrationNotice && <p role="status">Account created. Sign in to continue.</p>}
          {error && <p role="alert">{error}</p>}

          {isRegistering && (
            <>
              <label htmlFor="name">Name</label>
              <input id="name" name="name" autoComplete="name" maxLength={120} required />
            </>
          )}

          <label htmlFor="email">Email</label>
          <input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            defaultValue={isRegistering ? "" : registeredEmail}
            maxLength={254}
            required
            placeholder="name@example.com"
          />

          <label htmlFor="password">Password</label>
          <input
            id="password"
            name="password"
            type="password"
            autoComplete={isRegistering ? "new-password" : "current-password"}
            minLength={isRegistering ? 8 : undefined}
            required
          />

          <Button type="submit" variant="primary" size="lg" block disabled={isSubmitting}>
            {isSubmitting ? "Please wait..." : isRegistering ? "Create account" : "Sign in"}
          </Button>
        </form>
      </div>
    </main>
  );
}
