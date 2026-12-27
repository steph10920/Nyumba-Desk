import { useState } from "react";
import { supabase } from "../supabase";

export default function NewPassword({ done }) {
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const save = async (e) => {
    e.preventDefault();
    const { error } = await supabase.auth.updateUser({ password });
    if (error) return setErr(error.message);
    done();
  };
  return (
    <div className="login-form-wrap">
      <form className="login-form" onSubmit={save}>
        <h2>Choose a new password</h2>
        <label>New password
          <input type="password" required minLength={8} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {err && <p className="err" role="alert">{err}</p>}
        <button className="btn">Save password</button>
      </form>
    </div>
  );
}
