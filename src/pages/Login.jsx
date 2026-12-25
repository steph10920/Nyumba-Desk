import { useState } from "react";
import { supabase } from "../supabase";
import { Mark } from "../components/Brand";

const POINTS = [
  "Every property and unit in one place",
  "Tenants, leases and rent payments tracked",
  "See who is behind on rent at a glance",
];

export default function Login() {
  const [mode, setMode] = useState("in");
  const [f, setF] = useState({ email: "", password: "" });
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState({ text: "", ok: false });
  const signingIn = mode === "in";

  const submit = async (e) => {
    e.preventDefault();
    setMsg({ text: "", ok: false });
    setBusy(true);
    const { data, error } = signingIn ? await supabase.auth.signInWithPassword(f) : await supabase.auth.signUp(f);
    setBusy(false);
    if (error) setMsg({ text: error.message, ok: false });
    else if (!signingIn && !data.session) setMsg({ text: "Check your email to confirm your account, then sign in.", ok: true });
  };

  const switchMode = () => { setMode(signingIn ? "up" : "in"); setMsg({ text: "", ok: false }); };

  return (
    <div className="login">
      <aside className="login-brand">
        <div className="login-brand-top"><Mark size={46} /></div>
        <div>
          <h1>Property<br />Management<br />Kenya</h1>
          <p>Run all your rental properties from one dashboard.</p>
          <ul>{POINTS.map((p) => <li key={p}>{p}</li>)}</ul>
        </div>
        <svg className="skyline" viewBox="0 0 400 120" preserveAspectRatio="xMinYMax slice" aria-hidden="true">
          <g fill="#1f51ff" opacity=".45">
            <rect x="10" y="50" width="60" height="70" /><rect x="80" y="20" width="50" height="100" />
            <rect x="140" y="60" width="70" height="60" /><rect x="220" y="30" width="55" height="90" />
            <rect x="285" y="70" width="60" height="50" /><rect x="350" y="45" width="50" height="75" />
          </g>
        </svg>
      </aside>

      <div className="login-form-wrap">
        <form className="login-form" onSubmit={submit}>
          <h2>{signingIn ? "Welcome back" : "Create your account"}</h2>
          <p className="sub">{signingIn ? "Sign in to manage your properties." : "Register to start managing your properties. If your administrator invited you, use the email address they invited."}</p>

          <label>Email address
            <input type="email" required autoComplete="email" placeholder="you@example.com"
              value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
          </label>

          <label>Password
            <div className="pw">
              <input type={show ? "text" : "password"} required minLength={8}
                autoComplete={signingIn ? "current-password" : "new-password"}
                placeholder={signingIn ? "Your password" : "At least 8 characters"}
                value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
              <button type="button" className="link" onClick={() => setShow(!show)} aria-label={show ? "Hide password" : "Show password"}>
                {show ? "Hide" : "Show"}
              </button>
            </div>
          </label>

          {msg.text && <p className={msg.ok ? "ok" : "err"} role="alert">{msg.text}</p>}

          <button className="btn wide" disabled={busy}>
            {busy ? "Please wait…" : signingIn ? "Sign in" : "Create account"}
          </button>

          <p className="switch">
            {signingIn ? "New landlord?" : "Already registered?"}{" "}
            <button type="button" className="link" onClick={switchMode}>{signingIn ? "Create an account" : "Sign in"}</button>
          </p>
        </form>
      </div>
    </div>
  );
}