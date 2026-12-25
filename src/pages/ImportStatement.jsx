import { useState } from "react";
import { supabase } from "../supabase";
import { activeLeases, allocate, find, leaseName, leaseStats, money } from "../utils";

function parseCsv(text) {
  const rows = [[]];
  let cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c !== '"') cell += c; else if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
    else if (c === '"') q = true;
    else if (c === ",") { rows.at(-1).push(cell); cell = ""; }
    else if (c === "\n") { rows.at(-1).push(cell); cell = ""; rows.push([]); }
    else if (c !== "\r") cell += c;
  }
  rows.at(-1).push(cell);
  return rows;
}

// Accepts 2026-12-24 or the Kenyan 24/12/2026
const toDate = (s) => {
  let m = s.match(/^\s*(\d{4})-(\d\d)-(\d\d)/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^\s*(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  return m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : null;
};

export default function ImportStatement({ d, reload }) {
  const [rows, setRows] = useState([]);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const leases = activeLeases(d);

  const read = async (file) => {
    if (!file) return;
    const all = parseCsv((await file.text()).replace(/^\uFEFF/, ""));
    const h = all.findIndex((r) => r.some((c) => /paid in|amount|credit/i.test(c)) && r.some((c) => /date|time/i.test(c)));
    if (h < 0) return setMsg("No columns found for date and amount. Save the statement as CSV with a heading row.");
    const col = (re) => all[h].findIndex((c) => re.test(c));
    const at = { ref: col(/receipt|reference|transaction id/i), date: col(/date|time/i), amount: col(/paid in|credit|amount/i), account: col(/a\/?c|account/i) };
    if (at.ref < 0) return setMsg("The statement needs a receipt or reference column, so payments aren't recorded twice.");
    const seen = new Set(d.payments.map((p) => (p.reference || "").toUpperCase()));
    const out = [];
    for (const r of all.slice(h + 1)) {
      const ref = (r[at.ref] || "").trim().toUpperCase();
      const amount = Number((r[at.amount] || "").replace(/,/g, ""));
      const date = toDate(r[at.date] || "");
      if (!ref || !(amount > 0) || !date || seen.has(ref)) continue;
      seen.add(ref);
      const code = (r[at.account] || "").trim().toLowerCase();
      const unit = code && d.units.find((u) => (u.pay_code || "").toLowerCase() === code);
      out.push({ ref, amount, date, account: code, lease_id: leases.find((l) => l.unit_id === unit?.id)?.id || "" });
    }
    setRows(out);
    setMsg(out.length ? `${out.length} new payments found. Check the tenant for each one.` : "No new payments in this file.");
  };

  const save = async () => {
    setBusy(true);
    const chosen = rows.filter((r) => r.lease_id);
    const paidSoFar = [...d.payments];
    const inserts = [];
    for (const r of chosen) {
      const { parts } = leaseStats(find(d, "leases", r.lease_id), paidSoFar, d.charges, d.write_offs);
      const bal = Object.fromEntries(Object.entries(parts).map(([k, p]) => [k, p.balance]));
      for (const p of allocate(r.amount, bal)) {
        const row = { lease_id: r.lease_id, type: p.type, amount: p.amount, paid_on: r.date, method: "M-Pesa", reference: r.ref };
        inserts.push(row);
        paidSoFar.push(row);
      }
    }
    const { error } = await supabase.from("payments").insert(inserts);
    if (error) setMsg(`Nothing was saved: ${error.message}`);
    else {
      await reload();
      setRows(rows.filter((r) => !r.lease_id));
      setMsg(`${chosen.length} payments recorded.`);
    }
    setBusy(false);
  };

  return (
    <div>
      <h1>Import payments</h1>
      <p>Choose a CSV statement. Rows whose account number matches a unit pay code are matched for you.</p>
      <input type="file" accept=".csv,text/csv" onChange={(e) => read(e.target.files[0])} />
      {msg && <p role="status">{msg}</p>}
      {rows.length > 0 && (
        <>
          <div className="card" style={{ overflowX: "auto" }}>
            <table>
              <thead><tr><th>Date</th><th>Reference</th><th>Account</th><th>Amount</th><th>Tenant</th></tr></thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={r.ref}>
                    <td>{r.date}</td><td>{r.ref}</td><td>{r.account || "–"}</td><td>{money(r.amount)}</td>
                    <td>
                      <select value={r.lease_id} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, lease_id: e.target.value } : x)))}>
                        <option value="">Skip</option>
                        {leases.map((l) => <option key={l.id} value={l.id}>{leaseName(d, l)}</option>)}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button className="btn" disabled={busy || !rows.some((r) => r.lease_id)} onClick={save}>Record payments</button>
        </>
      )}
    </div>
  );
}
