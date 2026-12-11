import { FormEvent, useState } from "react";
import { supabase } from "./supabase";

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const signIn = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    setBusy(false);
    if (error) setMsg(error.message);
  };

  const signUp = async () => {
    if (!email || !password) return setMsg("Enter an email and password first.");
    setBusy(true);
    const { error } = await supabase.auth.signUp({ email, password });
    setBusy(false);
    setMsg(error ? error.message : "Check your email to confirm your account.");
  };

  return (
    <div className="login-page">
      <form className="login" onSubmit={signIn}>
        <h1>Trade Journal</h1>
        <p className="login-sub">Log in to your journal</p>
        <input type="email" placeholder="Email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} />
        <input type="password" placeholder="Password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} />
        <button type="submit" className="btn primary" disabled={busy}>Log in</button>
        <button type="button" className="btn ghost" disabled={busy} onClick={signUp}>Create an account</button>
        {msg && <p className="login-msg">{msg}</p>}
      </form>
    </div>
  );
}
