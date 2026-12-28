import { useState } from "react";
import { supabase } from "../supabase";
import { isPhoneLogin, toEmail } from "../phone";
import { ROLES } from "../permissions";

const EMPTY = { full_name: "", phone: "", password: "", role: "caretaker" };

export default function PhoneStaff({ reload }) {
  const [f, setF] = useState(EMPTY);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const send = async (reset) => {
    const email = toEmail(f.phone);
    if (!isPhoneLogin(email)) return setMsg({ ok: false, text: "Enter a phone number such as 0712345678." });
    setBusy(true); setMsg(null);
    const { data, error } = await supabase.functions.invoke("create-staff", { body: { ...f, email, reset } });
    setBusy(false);
    if (error || data.error) return setMsg({ ok: false, text: data?.error || "Could not reach the server. Is create-staff deployed?" });
    setMsg({ ok: true, text: reset ? "Password changed." : `Account created. They sign in with ${f.phone} and the password you set.` });
    setF(EMPTY); reload();
  };

  return (
    <details className="card">
      <summary>Staff without email (phone sign-in)</summary>
      <form className="agree-edit" onSubmit={(e) => { e.preventDefault(); send(false); }}>
        <label>Full name<input value={f.full_name} onChange={set("full_name")} /></label>
        <label>Phone number<input required type="tel" value={f.phone} onChange={set("phone")} /></label>
        <label>Password (at least 8 characters)<input required minLength={8} type="text" autoComplete="off" value={f.password} onChange={set("password")} /></label>
        <label>Access level
          <select value={f.role} onChange={set("role")}>{ROLES.filter((r) => r.value !== "admin").map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}</select>
        </label>
        <button className="btn" disabled={busy || !f.full_name.trim()}>Create account</button>
        <button type="button" className="link" disabled={busy || !f.phone || f.password.length < 8} onClick={() => send(true)}>Forgot password? Set this new password for the number</button>
        {msg && <p className={msg.ok ? "ok" : "err"} role="status">{msg.text}</p>}
      </form>
    </details>
  );
}
