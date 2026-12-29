import { useEffect, useState } from "react";
import { CONDITIONS, ITEMS, complete, dropped } from "../inspection";
import { supabase } from "../supabase";
import { Modal } from "./ui";
import { leaseName, leaseStats, money } from "../utils";

export default function MoveOut({ d, lease, onClose, onDone }) {
  const [date, setDate] = useState(() => new Date().toLocaleDateString("en-CA"));
  const [checks, setChecks] = useState({});
  const [before, setBefore] = useState({});
  useEffect(() => {
    supabase.from("inspections").select("kind, items").eq("lease_id", lease.id).then(({ data, error }) => {
      if (error) return setErr(error.message);
      const by = Object.fromEntries(data.map((r) => [r.kind, r.items]));
      setBefore(by.in || {});
      if (by.out) setChecks(by.out); // already filled in, for example by the caretaker
    });
  }, [lease.id]);
  // Only items whose condition got worse are charged
  const faults = ITEMS.filter((i) => checks[i]?.c && dropped(before[i]?.c, checks[i].c));
  const damages = faults.reduce((t, i) => t + (Number(checks[i].cost) || 0), 0);
  const note = faults.map((i) => `${i} (${before[i]?.c || "no record"} to ${checks[i].c}): ${money(Number(checks[i].cost) || 0)}`).join(", ");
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
    if (!complete(checks)) return setErr("Choose a condition for every item first.");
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
    // Keep the move-out report; one the tenant already signed stays as it is
    const kept = await supabase.from("inspections").upsert({ lease_id: lease.id, kind: "out", items: checks });
    if (kept.error && !/signed report/i.test(kept.error.message)) { setBusy(false); return setErr(kept.error.message); }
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
          <h4>Move-in compared with now</h4>
          {ITEMS.map((item) => {
            const worse = faults.includes(item);
            return (
              <div className={`check${worse ? " worse" : ""}`} key={item}>
                <span>{item}<small>At move-in: {before[item]?.c || "not recorded"}{worse && " · dropped"}</small></span>
                {CONDITIONS.map((c) => <button type="button" key={c} aria-pressed={checks[item]?.c === c} onClick={() => mark(item, { c })}>{c}</button>)}
                {worse && <input type="number" min="0" placeholder="Repair cost" value={checks[item].cost || ""} onChange={(e) => mark(item, { cost: e.target.value })} />}
              </div>
            );
          })}
          <button className="btn" onClick={save} disabled={busy}>Confirm move-out</button>
        </>
      )}
      {err && <p className="err" role="alert">{err}</p>}
    </Modal>
  );
}
