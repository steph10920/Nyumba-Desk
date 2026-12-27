import { useState } from "react";
import { supabase } from "../supabase";
import { usePerms } from "../permissions";
import { parseMessage } from "./parseMessage";
import { leaseName, leaseStats, money } from "../utils";

const ORDER = ["rent", "garbage", "water", "other"];

export default function PasteMessage({ d, reload }) {
  const { canWrite } = usePerms();
  const [text, setText] = useState("");
  const [f, setF] = useState({ code: "", amount: "", date: "" });
  const [leaseId, setLeaseId] = useState("");
  const [sure, setSure] = useState(false);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  if (!canWrite("payments")) return null;

  const read = (value) => { setText(value); setF(parseMessage(value)); setSure(false); setMsg(null); };
  const set = (k) => (e) => { setF({ ...f, [k]: e.target.value }); setSure(false); };
  const code = f.code.trim().toUpperCase(), amount = Number(f.amount);
  const lease = d.leases.find((l) => String(l.id) === leaseId);
  // Same tenant, day and total under another code is often the same money seen in a second message
  const similar = lease && d.payments.filter((p) => p.lease_id === lease.id && p.paid_on === f.date).reduce((t, p) => t + Number(p.amount), 0) === amount;

  const save = async (e) => {
    e.preventDefault();
    const fail = (t) => { setMsg({ ok: false, text: t }); setBusy(false); };
    setBusy(true);
    const found = await supabase.from("payments").select("id").ilike("reference", code).limit(1);
    if (found.error) return fail(found.error.message);
    if (found.data.length) return fail(`${code} is already recorded.`);
    // Clear rent first, then garbage, water and other. Anything extra is rent paid ahead.
    const st = leaseStats(lease, d.payments, d.charges, d.write_offs);
    let left = amount;
    const parts = [];
    for (const type of ORDER) {
      const take = Math.min(Math.max(st.parts[type]?.balance || 0, 0), left);
      if (take > 0) { parts.push({ type, amount: take }); left -= take; }
    }
    if (left > 0) {
      const rent = parts.find((p) => p.type === "rent");
      if (rent) rent.amount += left; else parts.push({ type: "rent", amount: left });
    }
    const method = /m-?pesa/i.test(text) ? "M-Pesa" : "Bank";
    const { error } = await supabase.from("payments").insert(parts.map((p) => ({ ...p, lease_id: lease.id, paid_on: f.date, method, reference: code })));
    if (error) return fail(error.message);
    setText(""); setF({ code: "", amount: "", date: "" }); setLeaseId(""); setBusy(false);
    setMsg({ ok: true, text: `Recorded ${money(amount)} (${code}).` });
    reload();
  };

  return (
    <details className="guide">
      <summary>Paste a payment message</summary>
      <form className="add" onSubmit={save}>
        <label className="wide-field">M-Pesa or bank message
          <textarea rows={4} value={text} onChange={(e) => read(e.target.value)} />
        </label>
        {text && (
          <>
            <label>Transaction code<input required value={f.code} onChange={set("code")} /></label>
            <label>Amount<input required type="number" min="1" step="any" value={f.amount} onChange={set("amount")} /></label>
            <label>Paid on<input required type="date" value={f.date} onChange={set("date")} /></label>
            <label>Tenant
              <select required value={leaseId} onChange={(e) => { setLeaseId(e.target.value); setSure(false); }}>
                <option value="">Choose…</option>
                {d.leases.filter((l) => l.status === "active").map((l) => <option key={l.id} value={l.id}>{leaseName(d, l)}</option>)}
              </select>
            </label>
            <p className="sub">Confirm the money reached your account before saving. A forwarded message can be edited or faked.</p>
            {similar && <label className="remember"><input type="checkbox" required checked={sure} onChange={(e) => setSure(e.target.checked)} /> This tenant already has {money(amount)} on this date. This is a separate payment.</label>}
            <button className="btn" disabled={busy || !code}>{busy ? "Saving…" : "Record payment"}</button>
          </>
        )}
        {msg && <p className={msg.ok ? "ok" : "err"} role="status">{msg.text}</p>}
      </form>
    </details>
  );
}
