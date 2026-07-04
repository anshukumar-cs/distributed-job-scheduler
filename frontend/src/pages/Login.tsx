import { useState } from "react";
import { api } from "../api/client";

export default function Login({ onLogin }: { onLogin: (token: string) => void }) {
const [email, setEmail] = useState("admin@acme.test");
  const [password, setPassword] = useState("password123");
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    try {
      const result = await api.login(email, password);
      onLogin(result.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed");
    }
  }

  return (
    <div style={{ display: "flex", height: "100vh", alignItems: "center", justifyContent: "center" }}>
      <form className="card" style={{ width: 340 }} onSubmit={submit}>
        <h2 style={{ marginTop: 0 }}>Sign in</h2>
        <div className="field">
          <label>Email</label>
          <input value={email} onChange={(e) => setEmail(e.target.value)} type="email" required />
        </div>
        <div className="field">
          <label>Password</label>
          <input value={password} onChange={(e) => setPassword(e.target.value)} type="password" required />
        </div>
        <button type="submit" style={{ width: "100%" }}>Sign in</button>
        {error && <div className="error">{error}</div>}
       <p style={{ fontSize: 12, color: "var(--muted)", marginTop: 12 }}>
  Seeded demo account: admin@acme.test / password123
</p>
      </form>
    </div>
  );
}
