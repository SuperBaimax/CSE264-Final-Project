import { useState } from "react";
import Button from "./components/Button.jsx";

export default function LoginPage({ onSignIn = () => {} }) {
  const [mode, setMode] = useState("signin");
  const [plan, setPlan] = useState("basic");

  // temp: send the sign-in details to the server
  const handleSignIn = (e) => {
    e.preventDefault();
    const { email, password } = Object.fromEntries(new FormData(e.target));
    console.log("sign in", { email, password });
    onSignIn(); // temp: opens the dashboard without checking the password
  };

  // temp: send the new account details to the server
  const handleRegister = (e) => {
    e.preventDefault();
    const { name, email, password } = Object.fromEntries(new FormData(e.target));
    console.log("register", { name, email, password, plan });
    onSignIn(); // testing: opens the dashboard without creating an account
  };

  return (
    <main className="page">
      <div className="card">
        <div className="tabs">
          <Button
            variant={mode === "signin" ? "primary" : "ghost"}
            block
            onClick={() => setMode("signin")}
          >
            Sign in
          </Button>
          <Button
            variant={mode === "register" ? "primary" : "ghost"}
            block
            onClick={() => setMode("register")}
          >
            Create account
          </Button>
        </div>

        {mode === "signin" ? (
          <form key="signin" onSubmit={handleSignIn}>
            <h1>Welcome back</h1>

            <label htmlFor="email">Email</label>
            <input id="email" name="email" type="email" autoComplete="email" required placeholder="name@example.com" />

            <label htmlFor="password">Password</label>
            <input id="password" name="password" type="password" autoComplete="current-password" required />

            <Button type="submit" variant="primary" size="lg" block>
              Sign in
            </Button>
          </form>
        ) : (
          <form key="register" onSubmit={handleRegister}>
            <h1>Create your account</h1>

            <label htmlFor="name">Name</label>
            <input id="name" name="name" autoComplete="name" required />

            <label htmlFor="reg-email">Email</label>
            <input id="reg-email" name="email" type="email" autoComplete="email" required placeholder="name@example.com" />

            <label htmlFor="reg-password">Password</label>
            <input id="reg-password" name="password" type="password" autoComplete="new-password" required minLength={8} placeholder="At least 8 characters" />

            <p className="label">Plan</p>
            <div className="plans">
              <Button
                variant={plan === "basic" ? "secondary" : "ghost"}
                className={plan === "basic" ? "selected" : ""}
                aria-pressed={plan === "basic"}
                onClick={() => setPlan("basic")}
              >
                Basic
              </Button>
              <Button
                variant={plan === "premium" ? "premium" : "ghost"}
                aria-pressed={plan === "premium"}
                onClick={() => setPlan("premium")}
              >
                Premium
              </Button>
            </div>

            <Button type="submit" variant={plan === "premium" ? "premium" : "primary"} size="lg" block>
              Create {plan === "premium" ? "Premium" : "Basic"} account
            </Button>
          </form>
        )}
      </div>
    </main>
  );
}
