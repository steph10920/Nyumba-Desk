import { useRef, useState } from "react";
import { supabase } from "../supabase";
import { usePerms } from "../permissions";

// fields: [key, label, type, options, required]  type: text | number | date | email | select
// Pass `initial` and `editId` to edit an existing row instead of adding a new one.
export default function AddForm({ table, fields, defaults = {}, initial, editId, transform = (r) => r, onDone, button = "Add" }) {
  const { canWrite } = usePerms();
  const [v, setV] = useState(initial || {});
  const [err, setErr] = useState("");
  // Ignore further clicks while a save is still on its way
  const saving = useRef(false);
  const [busy, setBusy] = useState(false);
  const set = (k, x) => setV({ ...v, [k]: x });

  const submit = async (e) => {
    e.preventDefault();
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    const done = () => { saving.current = false; setBusy(false); };
    let error, saved;
    try {
    if (editId) {
      const types = Object.fromEntries(fields.map(([k, , t = "text"]) => [k, t]));
      const row = {};
      for (const [k, x] of Object.entries(v)) {
        if (x === "") { if (types[k] !== "number") row[k] = null; } else row[k] = x;
      }
      ({ error } = await supabase.from(table).update(transform(row)).eq("id", editId));
    } else {
      const row = { ...defaults, ...Object.fromEntries(Object.entries(v).filter(([, x]) => x !== "")) };
      ({ data: saved, error } = await supabase.from(table).insert(transform(row)).select().single());
    }
    } catch (ex) {
      done();
      return setErr(ex.message);
    }
    done();
    if (error) return setErr(error.message);
    setErr("");
    if (!editId) setV({});
    onDone(saved);
  };

  if (!canWrite(table)) return null;
  return (
    <>
      <form className="add" onSubmit={submit}>
        {fields.map(([k, label, type = "text", options = [], required]) => (
          <label key={k}>{label}
            {type === "select" ? (
              <select required={required} value={v[k] ?? ""} onChange={(e) => set(k, e.target.value)}>
                <option value="">Choose…</option>
                {options.map((o) => {
                  const { value, label: text } = typeof o === "string" ? { value: o, label: o } : o;
                  return <option key={value} value={value}>{text}</option>;
                })}
              </select>
            ) : (
              <input type={type} step={type === "number" ? "any" : undefined} required={required} value={v[k] ?? ""} onChange={(e) => set(k, e.target.value)} />
            )}
          </label>
        ))}
        <button className="btn" disabled={busy}>{busy ? "Saving…" : button}</button>
      </form>
      {err && <p className="err">{err}</p>}
    </>
  );
}
