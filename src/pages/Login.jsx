import { useEffect, useState } from "react";
import { canUseFingerprint, confirmIdentity, forgetLogin, saveLogin, savedLogin } from "../components/Fingerprint";
import { isPhoneLogin, toEmail } from "../phone";
import { supabase } from "../supabase";

const POINTS = [
  "Every property and unit in one place",
  "Tenants, leases and rent payments tracked",
  "See who is behind on rent at a glance",
];

import Credit from "../components/Credit";

export default function Login({ notice }) {
  const [mode, setMode] = useState("in");
  const [f, setF] = useState({ email: "", password: "" });
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState({ text: "", ok: false });
  const signingIn = mode === "in";
  const native = !!window.Capacitor?.isNativePlatform();

  // Signs in with the saved login. The first time, it saves the one typed in the boxes.
  const withFingerprint = async () => {
    const say = (text) => setMsg({ text, ok: false });
    say("");
    if (!(await canUseFingerprint())) return say("Add a fingerprint in your phone's settings first.");
    const saved = await savedLogin();
    if (!saved && (!f.email || !f.password)) return say("Fingerprint is not set up yet. Type your email and password, then tap the fingerprint.");
    if (!(await confirmIdentity())) return;
    setBusy(true);
    localStorage.removeItem("lastActive");
    const { data, error } = await supabase.auth.signInWithPassword({ ...(saved || f), email: toEmail((saved || f).email) });
    if (!error) {
      localStorage.setItem("fingerprint", data.user.id);
      if (!saved) await saveLogin(f);
      return;
    }
    setBusy(false);
    // A changed password makes the saved one useless
    if (saved && /invalid login/i.test(error.message)) {
      await forgetLogin();
      return say("Your password has changed. Type the new one, then tap the fingerprint.");
    }
    say(error.message);
  };
  // Like banking apps: once set up, ask for the finger as soon as the screen opens
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    savedLogin().then((login) => {
      if (!login) return;
      setSaved(true);
      if (sessionStorage.getItem("manualSignOut")) return sessionStorage.removeItem("manualSignOut");
      withFingerprint();
    });
  }, []);

  const forgot = async () => {
    if (!f.email) return setMsg({ text: "Type your email address first.", ok: false });
    if (isPhoneLogin(toEmail(f.email))) return setMsg({ text: "Ask your admin to set a new password for your phone number.", ok: false });
    // The link must open the website; inside the app the page address is not a real website
    const redirectTo = import.meta.env.VITE_SITE_URL || (window.Capacitor?.isNativePlatform() ? undefined : window.location.origin);
    const { error } = await supabase.auth.resetPasswordForEmail(f.email, { redirectTo });
    setMsg(error ? { text: error.message, ok: false } : { text: "If that email has an account, a reset link is on its way.", ok: true });
  };

  const submit = async (e) => {
    e.preventDefault();
    setMsg({ text: "", ok: false });
    setBusy(true);
    localStorage.removeItem("lastActive");
    const { data, error } = signingIn ? await supabase.auth.signInWithPassword({ ...f, email: toEmail(f.email) }) : await supabase.auth.signUp(f);
    setBusy(false);
    if (error) setMsg({ text: error.message, ok: false });
    else if (!signingIn && !data.session) setMsg({ text: "Check your email to confirm your account, then sign in.", ok: true });
  };

  const switchMode = () => { setMode(signingIn ? "up" : "in"); setMsg({ text: "", ok: false }); };

  return (
    <div className="login">
      <aside className="login-brand">
        
        <div>
          <img className="logo" src="./logo.png" alt="Nyumba Desk. Rent Smart. Manage Better." />
          <p>Run all your rental properties from one dashboard.</p>
          <ul>{POINTS.map((p) => <li key={p}>{p}</li>)}</ul>
        </div>
        <svg className="skyline" viewBox="0 0 400 120" preserveAspectRatio="xMinYMax slice" aria-hidden="true">
          <g fill="#e0a61b" opacity=".55">
            <rect x="10" y="50" width="60" height="70" /><rect x="80" y="20" width="50" height="100" />
            <rect x="140" y="60" width="70" height="60" /><rect x="220" y="30" width="55" height="90" />
            <rect x="285" y="70" width="60" height="50" /><rect x="350" y="45" width="50" height="75" />
          </g>
        </svg>
      </aside>

      <div className="login-form-wrap">
        <form className="login-form" onSubmit={submit}>
          <h2>{signingIn ? `Welcome back ${localStorage.getItem("userName") || ""} 👋` : "Create your account"}</h2>
          <p className="sub">{signingIn ? "Sign in to manage your properties." : "Register to start managing your properties. If your administrator invited you, use the email address they invited."}</p>

          {notice && <p className="notice" role="status">{notice}</p>}

          <label>{signingIn ? "Email or phone" : "Email address"}
            <input type={signingIn ? "text" : "email"} required autoComplete="username" placeholder={signingIn ? "Email or phone number" : "you@example.com"}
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

          {signingIn && <button type="button" className="link" onClick={forgot}>Forgot password?</button>}

          {msg.text && <p className={msg.ok ? "ok" : "err"} role="alert">{msg.text}</p>}

          <div className="signrow">
          <button className="btn wide" disabled={busy}>
            {busy ? "Please wait…" : signingIn ? "Sign in" : "Create account"}
          </button>
          {signingIn && native && (
            <button type="button" className="fp" onClick={withFingerprint} disabled={busy} aria-label="Sign in with fingerprint">
              <svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
                <path d="M5 8a8.5 8.5 0 0 1 14 0M3.5 13a8.5 8.5 0 0 1 .4-2.6M20.5 13v-1.5M7 19.5c-.8-2-1-4-1-6.5a6 6 0 0 1 12 0c0 1.5 0 2.5-.3 3.5M9 21c-.8-2.5-1-5-1-8a4 4 0 0 1 8 0c0 3 .2 5 1 6.5M12 13c0 3.5.5 6 1.5 8.5" />
              </svg>
            </button>
          )}
          </div>

          {signingIn && native && (
            <p className="hint">{saved ? <button type="button" className="link" onClick={async () => { await forgetLogin(); localStorage.removeItem("fingerprint"); localStorage.removeItem("userName"); setSaved(false); }}>Not you? Remove saved fingerprint login</button> : "Tap the fingerprint to set up quick sign-in"}</p>
          )}

          <p className="switch">
            {signingIn ? "New landlord?" : "Already registered?"}{" "}
            <button type="button" className="link" onClick={switchMode}>{signingIn ? "Create an account" : "Sign in"}</button>
          </p>
          <Credit />
        </form>
      </div>
    </div>
  );
}