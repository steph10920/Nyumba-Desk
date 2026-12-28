import { useState } from "react";
import { supabase } from "../supabase";

export default function ChangeEmail() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  const save = async (e) => {
    e.preventDefault();
    setBusy(true); setMsg(null);
    const fail = (text) => { setMsg({ ok: false, text }); setBusy(false); };
    const next = email.trim().toLowerCase();
    const current = (await supabase.auth.getUser()).data.user?.email;
    if (!current) return fail("Check your internet and try again.");
    if (next === current) return fail("That is already your email.");
    // Ask for the password again, so an unlocked phone is not enough
    const check = await supabase.auth.signInWithPassword({ email: current, password });
    if (check.error) return fail(/invalid login/i.test(check.error.message) ? "That password is not correct." : check.error.message);
    // The confirmation link must open the website, not the app's own address
    const site = import.meta.env.VITE_SITE_URL || (window.Capacitor?.isNativePlatform() ? undefined : window.location.origin);
    const { error } = await supabase.auth.updateUser({ email: next }, { emailRedirectTo: site });
    if (error) return fail(error.message);
    setEmail(""); setPassword(""); setBusy(false);
    setMsg({ ok: true, text: `Check ${next} and ${current}, and open the confirmation link in each. Your email stays the same until you do.` });
  };

  return (
    <details className="card">
      <summary>Change email</summary>
      <form className="agree-edit" onSubmit={save}>
        <label>New email<input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label>Current password<input type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        <button className="btn" disabled={busy}>{busy ? "Sending…" : "Change email"}</button>
        {msg && <p className={msg.ok ? "ok" : "err"} role="status">{msg.text}</p>}
      </form>
    </details>
  );
}
