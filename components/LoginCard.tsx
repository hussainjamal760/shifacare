"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";

const DEMO = [
  ["Reception", "reception"], ["Bilal", "bilal"], ["Usama", "usama"], ["Rabia", "rabia"], ["Hira", "hira"],
  ["Dr. Nadia", "nadia"], ["Dr. Kashif", "kashif"], ["Dr. Amna", "amna"],
] as const;

export default function LoginCard({ signedIn }: { signedIn: { name: string; to: string } | null }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const button = useRef<HTMLButtonElement>(null);

  async function logIn(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setError("");
    const response = await fetch("/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) }).catch(() => null);
    const body = await response?.json().catch(() => null);
    if (response?.ok && body?.to) return router.push(body.to);
    setError(body?.error ?? "The connection dropped. Check your internet and try again.");
    setBusy(false);
  }

  return (
    <div className="login">
      {signedIn && <p className="signed-in">You are logged in as {signedIn.name}. <a href={signedIn.to}>Open your screen</a></p>}
      <form onSubmit={logIn}>
        <label htmlFor="email">Email</label>
        <input id="email" type="email" required autoComplete="username" autoCapitalize="none" spellCheck={false} value={email} onChange={(e) => setEmail(e.target.value)} aria-describedby={error ? "login-error" : undefined} />
        <label htmlFor="password">Password</label>
        <div className="password">
          <input id="password" type={visible ? "text" : "password"} required autoComplete="current-password" autoCapitalize="none" spellCheck={false} value={password} onChange={(e) => setPassword(e.target.value)} aria-describedby={error ? "login-error" : undefined} />
          <button type="button" className="link" aria-pressed={visible} onClick={() => setVisible(!visible)}>{visible ? "Hide" : "Show"}<span className="sr-only"> password</span></button>
        </div>
        {error && <p className="notice error" id="login-error" role="alert">{error}</p>}
        <button ref={button} className="button primary" disabled={busy}>{busy ? "Logging in..." : "Log in"}</button>
      </form>
      <fieldset className="demo">
        <legend>Fill in a demo account</legend>
        {DEMO.map(([label, name]) => (
          <button key={name} type="button" aria-pressed={email === `${name}@shifacare.example`} onClick={() => { setEmail(`${name}@shifacare.example`); setPassword("Demo123!"); setError(""); button.current?.focus(); }}>{label}</button>
        ))}
      </fieldset>
    </div>
  );
}
