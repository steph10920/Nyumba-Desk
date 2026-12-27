import { useState } from "react";
import { supabase } from "../supabase";
import MeterScan from "./MeterScan";
import { activeLeases, find, money, unitName } from "../utils";

// One screen per property: type or scan each house's reading, then save them together
export default function BulkReadings({ d, previous, makeBill, onDone }) {
  const [property, setProperty] = useState("");
  const [period, setPeriod] = useState(() => new Date().toLocaleDateString("en-CA").slice(0, 7));
  const key = `readings-${property}-${period}`;
  const [all, setAll] = useState({});
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  // Kept on the device, so a sign out or closed app does not lose a half finished round
  const draft = all[key] || JSON.parse(localStorage.getItem(key) || "{}");
  const set = (id, patch) => setAll((old) => {
    const cur = old[key] || JSON.parse(localStorage.getItem(key) || "{}");
    const next = { ...cur, [id]: { ...cur[id], ...patch } };
    localStorage.setItem(key, JSON.stringify(next));
    return { ...old, [key]: next };
  });

  const billed = new Set(d.charges.filter((c) => c.type === "water" && c.period === period).map((c) => c.lease_id));
  const leases = activeLeases(d)
    .filter((l) => String(find(d, "units", l.unit_id)?.property_id) === property && !billed.has(l.id))
    .sort((a, b) => unitName(d, find(d, "units", a.unit_id)).localeCompare(unitName(d, find(d, "units", b.unit_id)), undefined, { numeric: true }));
  const prevOf = (l) => draft[l.id]?.prev ?? previous("lease_id", { lease_id: l.id, period }).prev_reading;
  const filled = leases.filter((l) => (draft[l.id]?.curr ?? "") !== "");

  const save = async () => {
    setErr(""); setBusy(true);
    try {
      const rows = filled.map((l) => {
        try {
          return makeBill({ lease_id: l.id, period, prev_reading: prevOf(l), curr_reading: draft[l.id].curr });
        } catch (e) {
          throw new Error(`${unitName(d, find(d, "units", l.unit_id))}: ${e.message}`);
        }
      });
      const { error } = await supabase.from("charges").insert(rows);
      if (error) throw error;
      localStorage.removeItem(key);
      onDone();
    } catch (e) {
      setErr(e.message);
    }
    setBusy(false);
  };

  return (
    <div className="card">
      <div className="head"><h3>Readings by property</h3></div>
      <div className="toolbar">
        <select value={property} onChange={(e) => setProperty(e.target.value)} aria-label="Property">
          <option value="">Choose a property…</option>
          {d.properties.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <input type="month" value={period} onChange={(e) => setPeriod(e.target.value)} aria-label="Month" />
      </div>
      {property && !leases.length && <p className="sub">Every occupied house here is already billed for this month.</p>}
      {leases.map((l) => {
        const prev = prevOf(l), curr = draft[l.id]?.curr ?? "";
        return (
          <div className="reading" key={l.id}>
            <b>{unitName(d, find(d, "units", l.unit_id))}<small>{find(d, "tenants", l.tenant_id)?.name}</small></b>
            <label>Previous<input type="number" value={prev} onChange={(e) => set(l.id, { prev: e.target.value })} /></label>
            <label>Current<input type="number" value={curr} onChange={(e) => set(l.id, { curr: e.target.value })} /></label>
            <MeterScan previous={prev} onReading={(n) => set(l.id, { curr: n })} />
          </div>
        );
      })}
      {err && <p className="err" role="alert">{err}</p>}
      {filled.length > 0 && <button className="btn" disabled={busy} onClick={save}>{busy ? "Saving…" : `Save ${filled.length} ${filled.length === 1 ? "bill" : "bills"}`}</button>}
    </div>
  );
}
