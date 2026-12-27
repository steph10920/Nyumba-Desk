import { useEffect, useState } from "react";
import { supabase } from "../supabase";

const START = { reminders: false, due_day: 5, days_before: 3, days_after: 3, late_fees: false, grace_days: 5, fee: 0, fee_is_percent: false };
const NUMBERS = [["due_day", "Rent due on day of month"], ["days_before", "Remind days before"], ["days_after", "Remind days after"], ["grace_days", "Grace period (days)"], ["fee", "Late fee"]];

export default function AutomationSettings({ me }) {
  const [f, setF] = useState(null);
  const [msg, setMsg] = useState("");
  useEffect(() => {
    supabase.from("automation_settings").select("*").eq("owner_id", me.owner_id).maybeSingle()
      .then(({ data, error }) => (error ? setMsg("Run supabase/automation.sql to turn this on.") : setF(data || START)));
  }, [me.owner_id]);
  if (!f) return msg ? <p className="sub">{msg}</p> : null;
  const save = async (e) => {
    e.preventDefault();
    const { error } = await supabase.from("automation_settings").upsert({ ...f, owner_id: me.owner_id });
    setMsg(error ? error.message : "Saved.");
  };
  const check = (k, label) => (
    <label><input type="checkbox" checked={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.checked })} /> {label}</label>
  );
  return (
    <form className="add settings" onSubmit={save}>
      <h3>Automatic reminders and late fees</h3>
      {check("reminders", "Send WhatsApp rent reminders")}
      {check("late_fees", "Add late fees (only if your tenancy agreements allow it)")}
      {check("fee_is_percent", "Late fee is a percentage of monthly rent")}
      {NUMBERS.map(([k, label]) => (
        <label key={k}>{label}
          <input type="number" min="0" step="any" required value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
        </label>
      ))}
      <button className="btn">Save</button>
      {msg && <p className="sub" role="status">{msg}</p>}
    </form>
  );
}
