import { useState } from "react";
import { supabase } from "../supabase";
import { Modal } from "./ui";
import { leaseName, leaseStats, money } from "../utils";

// Checked against how the house was handed over
const ITEMS = ["Walls and paint", "Floor", "Doors and locks", "Keys returned", "Windows", "Electrical fittings", "Plumbing and taps", "Toilet and sink"];

export default function MoveOut({ d, lease, onClose, onDone }) {
  const [date, setDate] = useState(() => new Date().toLocaleDateString("en-CA"));
  const [checks, setChecks] = useState({});
  const faults = ITEMS.filter((i) => checks[i]?.bad);
  const damages = faults.reduce((t, i) => t + (Number(checks[i].cost) || 0), 0);
  const ok = ITEMS.filter((i) => checks[i] && !checks[i].bad);
  const note = faults.map((i) => `${i}: ${money(Number(checks[i].cost) || 0)}`).join(", ");
  const inspected = faults.length + ok.length === ITEMS.length;
  const mark = (item, patch) => setChecks((c) => ({ ...c, [item]: { ...c[item], ...patch } }));
  const [saved, setSaved] = useState(false);
  const [err, setErr] = useState("");
  const st = leaseStats({ ...lease, end_date: date }, d.payments, d.charges, d.write_offs);
  const parts = Object.entries(st.parts).filter(([, p]) => p.balance > 0).map(([type, p]) => ({ type, amount: p.balance }));
  const deposit = Number(lease.deposit) || 0, unpaid = st.balance, extra = Number(damages) || 0;
  const refund = deposit - unpaid - extra;
  const [busy, setBusy] = useState(false);
  const save = async () => {
    const today = new Date().toLocaleDateString("en-CA");
    if (!date || date > today || (lease.start_date && date < lease.start_date)) return setErr("Choose a date between the start of the lease and today.");
    if (extra < 0) return setErr("Damage costs cannot be negative.");
    if (!inspected) return setErr("Mark every item on the inspection first.");
    if (faults.some((i) => Number(checks[i].cost) < 0)) return setErr("Damage costs cannot be negative.");
    setErr(""); setBusy(true);
    // Damages are billed to the tenant, so anything the deposit misses stays on their balance
    const due = [...parts];
    if (extra > 0) {
      const other = due.findIndex((p) => p.type === "other");
      if (other < 0) due.push({ type: "other", amount: extra });
      else due[other] = { type: "other", amount: due[other].amount + extra };
    }
    // Only what the deposit covers is recorded as paid; the rest stays owing
    let left = Math.max(Math.min(deposit, unpaid + extra), 0);
    const covered = due.map((p) => { const amount = Math.min(p.amount, left); left -= amount; return { ...p, amount }; }).filter((p) => p.amount > 0);
    const { error } = await supabase.rpc("move_out", { p_lease: lease.id, p_date: date, p_deposit: deposit, p_unpaid: unpaid, p_damages: extra, p_note: note, p_parts: covered });
    setBusy(false);
    if (error) setErr(error.message); else setSaved(true);
  };
  return (
    <Modal title="Move-out settlement" onClose={saved ? onDone : onClose}>
      <div className="receipt">
        <h3>{leaseName(d, lease)}</h3>
        <p>Moved out: {date}</p>
        <p>Deposit held: <b>{money(deposit)}</b></p>
        {parts.map((p) => <p key={p.type}>Unpaid {p.type}: {money(p.amount)}</p>)}
        {st.credit > 0 && <p>Credit from overpayment: {money(st.credit)}</p>}
        <p>Damages: {money(extra)}{note && ` (${note})`}</p>
        <p><b>{refund >= 0 ? `Refund to tenant: ${money(refund)}` : `Tenant still owes: ${money(-refund)}`}</b></p>
      </div>
      {saved ? <button className="btn" onClick={() => window.print()}>Print statement</button> : (
        <>
          <label>Move-out date<input type="date" min={lease.start_date || undefined} max={new Date().toLocaleDateString("en-CA")} value={date} onChange={(e) => setDate(e.target.value)} /></label>
          <h4>Inspection: is it as they found it?</h4>
          {ITEMS.map((item) => (
            <div className="check" key={item}>
              <span>{item}</span>
              <button type="button" aria-pressed={checks[item]?.bad === false} onClick={() => mark(item, { bad: false })}>OK</button>
              <button type="button" aria-pressed={checks[item]?.bad === true} onClick={() => mark(item, { bad: true })}>Damaged</button>
              {checks[item]?.bad && <input type="number" min="0" placeholder="Repair cost" value={checks[item].cost || ""} onChange={(e) => mark(item, { cost: e.target.value })} />}
            </div>
          ))}
          <button className="btn" onClick={save} disabled={busy}>Confirm move-out</button>
        </>
      )}
      {err && <p className="err" role="alert">{err}</p>}
    </Modal>
  );
}
