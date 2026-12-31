import { ask } from "../popups";
import PasteMessage from "../components/PasteMessage";
import { DeleteButton, EditButton, Modal } from "../components/ui";
import { useMemo, useState } from "react";
import { supabase } from "../supabase";
import AddForm from "../components/AddForm";
import DataTable from "../components/DataTable";
import Receipt from "../components/Receipt";
import { usePerms } from "../permissions";
import { METHODS, PAY_TYPES, typeLabel } from "../fields";
import { activeLeases, downloadCsv, find, leaseName, leaseStats, money, monthlyStatement, owed, unitName } from "../utils";

const sum = (rows, f) => rows.reduce((t, x) => t + f(x), 0);
const initials = (name = "") => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("") || "?";
const hue = (name = "") => [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
const fmt = (s) => (s ? new Date(s).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "–");
const fmtMonth = (k) => new Date(`${k}-01T00:00:00`).toLocaleDateString(undefined, { month: "short", year: "numeric" });
const dash = (n) => (Number(n) ? money(n) : "–");
// Positive = owed, negative = credit held in that category
const owedOrCredit = (n) => (n > 0 ? money(n) : n < -0.004 ? <span className="muted">{money(-n)} credit</span> : "–");

// Columns for any monthly statement (the statement popup and the tenant page share them)
const stmtCols = [
  ["Month", (r) => <b>{fmtMonth(r.month)}</b>],
  ["Brought fwd", (r) => (r.bf > 0.004 ? money(r.bf) : r.bf < -0.004 ? <span className="muted">{money(-r.bf)} credit</span> : "–")],
  ["Billed", (r) => dash(r.billed)],
  ["Paid", (r) => dash(r.paid)],
  ["Written off", (r) => dash(r.written)],
  ["Balance", (r) => r.balance > 0.004
    ? <span className="badge bad">{money(r.balance)} owed</span>
    : r.balance < -0.004
      ? <span className="badge ok">{money(-r.balance)} credit</span>
      : <span className="badge muted">Cleared</span>],
];

// Tenant avatar + name, with the unit underneath. With onOpen it becomes a button that opens the tenant's page.
function Who({ d, lease, onOpen, note }) {
  const t = find(d, "tenants", lease?.tenant_id);
  const name = t?.name || "Unknown";
  const inner = (
    <>
      <span className="avatar" style={{ "--h": hue(name) }}>{initials(name)}</span>
      <div>
        <b style={onOpen && t ? { color: "var(--brand)" } : undefined}>{name}</b>
        <small>{unitName(d, find(d, "units", lease?.unit_id))}</small>
        {note && <small style={{ display: "block" }}>{note}</small>}
      </div>
    </>
  );
  if (onOpen && t) {
    return (
      <button type="button" className="who" title="Open tenant page" onClick={() => onOpen(t.id)}
        style={{ background: "none", border: 0, padding: 0, cursor: "pointer", textAlign: "left", color: "inherit" }}>
        {inner}
      </button>
    );
  }
  return <div className="who">{inner}</div>;
}

// Reads an M-Pesa SMS and pulls out the important details.
// "SGH7K2L9QX Confirmed. You have received Ksh15,000.00 from JOHN DOE 0712345678 on 17/11/26 at 2:15 PM."
// "SGH7K2L9QX Confirmed. Ksh15,000.00 received from 254712345678 JOHN DOE. Account Number A12 on 17/11/26 at 2:15 PM"
function parseMpesa(text = "") {
  const t = text.replace(/\s+/g, " ").trim();
  const PHONE = "(?:\\+?254\\d{9}|0\\d{9})";
  const code = (t.match(/M-?PESA ref(?:erence)?\.?:?\s*([A-Z0-9]{10})\b/i) || [])[1]
    || (t.match(/\b(?=[A-Z0-9]*[A-Z])(?=[A-Z0-9]*\d)[A-Z0-9]{10}\b/) || [])[0] || "";
  const amount = Number(((t.match(/(?:Ksh|KES)\.?\s?([\d,]+(?:\.\d{1,2})?)/i) || [])[1] || "").replace(/,/g, "")) || "";

  const dm = t.match(/\bon (\d{1,2})\/(\d{1,2})\/(\d{2,4})/i);
  let paid_on = "";
  if (dm) {
    const y = dm[3].length === 2 ? "20" + dm[3] : dm[3];
    paid_on = `${y}-${dm[2].padStart(2, "0")}-${dm[1].padStart(2, "0")}`;
  }

  const tm = t.match(/\bat (\d{1,2}):(\d{2})\s?(AM|PM)?/i);
  let paid_time = "";
  if (tm) {
    let h = Number(tm[1]);
    const ap = (tm[3] || "").toUpperCase();
    if (ap === "PM" && h < 12) h += 12;
    if (ap === "AM" && h === 12) h = 0;
    paid_time = `${String(h).padStart(2, "0")}:${tm[2]}`;
  }

  const payer_phone = (t.match(new RegExp(PHONE)) || [])[0] || "";
  // Paybill style first ("from 2547… JOHN DOE. Account…"), then till/send style ("from JOHN DOE 07… on …")
  let payer_name = (t.match(new RegExp(`from\\s+${PHONE}\\s+([A-Za-z' ]+?)(?:\\.|\\s+Account|\\s+on\\s)`, "i")) || [])[1] || "";
  if (!payer_name) payer_name = (t.match(new RegExp(`from\\s+(.+?)\\s+(?:${PHONE}|\\d{3}\\*+\\d+|on\\s)`, "i")) || [])[1] || "";
  // "Ksh 7000.00 sent to KCB Pay Bill 522522 for account 126***1195 BRENDA ATIENO JA has been received on …"
  // This is the tenant's own confirmation. The name after the account is who RECEIVED the money, not who paid.
  const sentTo = (t.match(/sent to\s+(.+?)\s+for account\s+(\S+)\s+(.+?)\s+has been received/i)) || [];
  const account_ref = sentTo[2]
    || (t.match(/Account(?: Number| No\.?)?\s*:?\s*([A-Za-z0-9\-\/]+)/i) || [])[1] || "";
  const paid_to = sentTo[1] ? `${sentTo[1]}${sentTo[3] ? " – " + sentTo[3] : ""}` : "";

  return { code, amount, paid_on, paid_time, payer_name: payer_name.trim(), payer_phone, account_ref, paid_to };
}

export default function Payments({ d, reload }) {
  const [err, setErr] = useState("");
  const [receipt, setReceipt] = useState(null);
  const [adding, setAdding] = useState(false);
  const [tab, setTab] = useState("ledger");
  const [sms, setSms] = useState("");
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const [month, setMonth] = useState("all"); // ledger month filter: "all" or "YYYY-MM"
  const [stmtId, setStmtId] = useState(null); // lease id whose monthly statement is open
  const [tenantId, setTenantId] = useState(null); // tenant whose page is open
  const { canWrite } = usePerms();

  const openTenant = (id) => { setTenantId(id); setAdding(false); setErr(""); window.scrollTo?.({ top: 0 }); };
  const closeTenant = () => { setTenantId(null); setAdding(false); setErr(""); };

  // Bank statement lines. Rename d.statement_lines to whatever your Import payments page stores.
  const statement = d.statement_lines || [];
  const inStatement = (ref) =>
    !!ref && statement.some((row) => Object.values(row).some((v) => String(v ?? "").toUpperCase().includes(String(ref).toUpperCase())));

  const opts = (rows) => rows.map((l) => ({ value: l.id, label: leaseName(d, l) }));
  const fields = (leases) => [
    ["lease_id", "Lease", "select", leases, true], ["type", "Payment for", "select", PAY_TYPES, true],
    ["amount", "Amount", "number", [], true], ["paid_on", "Paid on", "date", [], true],
    ["method", "Method", "select", METHODS], ["reference", "Reference"],
  ];

  const arrears = useMemo(
    () => activeLeases(d)
      .map((l) => ({ ...l, ...leaseStats(l, d.payments, d.charges, d.write_offs) })),
    [d]
  );
  const ledger = useMemo(() => [...d.payments].sort((a, b) => b.paid_on.localeCompare(a.paid_on)), [d.payments]);

  const thisMonth = new Date().toLocaleDateString("en-CA").slice(0, 7);
  // Months that have payments (newest first), always including the current month.
  const months = [...new Set([thisMonth, ...ledger.map((p) => p.paid_on.slice(0, 7))])].sort().reverse();
  const shown = month === "all" ? ledger : ledger.filter((p) => p.paid_on.startsWith(month));
  const shownTotal = sum(shown, (p) => Number(p.amount) || 0);
  const collected = sum(ledger.filter((p) => p.paid_on.startsWith(thisMonth)), (p) => Number(p.amount) || 0);
  // Arrears are based on real debt (owed), so a credit in one category never hides a debt in another.
  const inArrears = arrears.filter((l) => l.owed > 0.004);
  const outstanding = sum(inArrears, (l) => l.owed);
  const writtenOff = sum(d.write_offs, (w) => Number(w.amount) || 0);

  // Ledger = one row per tenant. Each row sums that tenant's payments for the chosen month (or all months).
  const tenantRows = (() => {
    const m = new Map();
    for (const p of shown) { // shown is newest first, so the first payment seen is the latest
      const lease = find(d, "leases", p.lease_id);
      const id = lease?.tenant_id ?? `lease-${p.lease_id}`;
      const r = m.get(id) || { id, tenant_id: lease?.tenant_id, lease, count: 0, total: 0, last: p, refs: [] };
      r.count += 1; r.total += Number(p.amount) || 0; r.refs.push(p.reference || "");
      m.set(id, r);
    }
    return [...m.values()].map((r) => {
      const mine = arrears.filter((l) => l.tenant_id === r.tenant_id);
      return { ...r, owed: sum(mine, (l) => l.owed), credit: sum(mine, (l) => l.credit) };
    }).sort((a, b) => b.last.paid_on.localeCompare(a.last.paid_on));
  })();
  const tenantsWithPayments = new Set(ledger.map((p) => find(d, "leases", p.lease_id)?.tenant_id)).size;

  // ---- Tenant page data: every payment, balance and statement for one tenant ----
  const tenant = tenantId ? find(d, "tenants", tenantId) : null;
  const tp = useMemo(() => {
    if (!tenantId) return null;
    const leases = d.leases.filter((l) => l.tenant_id === tenantId);
    const ids = new Set(leases.map((l) => l.id));
    const payments = d.payments.filter((p) => ids.has(p.lease_id)).sort((a, b) => b.paid_on.localeCompare(a.paid_on));
    const writeoffs = d.write_offs.filter((w) => ids.has(w.lease_id));
    const per = leases.map((l) => ({ lease: l, stats: leaseStats(l, d.payments, d.charges, d.write_offs), stmt: monthlyStatement(l, d) }));
    const part = (k) => sum(per, (x) => x.stats.parts[k]?.balance || 0);
    return {
      leases, per, payments, writeoffs,
      paid: sum(per, (x) => x.stmt.paid), billed: sum(per, (x) => x.stmt.billed), balance: sum(per, (x) => x.stmt.balance),
      parts: { Rent: part("rent"), Water: part("water"), Garbage: part("garbage"), Other: part("other") },
    };
  }, [tenantId, d]);
  const activeIds = new Set(activeLeases(d).map((l) => l.id));
  const leaseChoices = tenantId ? activeLeases(d).filter((l) => l.tenant_id === tenantId) : activeLeases(d);

  const clearLoss = async (l) => {
    const max = l.parts.rent.balance;
    const amt = Number(await ask(`Clear this rent debt and record it as a permanent loss.\nAmount to write off (up to ${max}):`, { title: "Write off debt", ok: "Write off", value: String(max), danger: true }));
    if (!amt || amt <= 0) return;
    const { error } = await supabase.from("write_offs").insert({ lease_id: l.id, amount: Math.min(amt, max), note: "Cleared by agency" });
    if (error) setErr(error.message); else reload();
  };

  // Paste an M-Pesa message, read the transaction ID and details, suggest the lease.
  const readMessage = () => {
    const p = parseMpesa(sms);
    const words = p.payer_name.toLowerCase().split(" ").filter((w) => w.length > 2);
    const last9 = (x = "") => String(x).replace(/\D/g, "").slice(-9);
    const guess = leaseChoices.find((l) => {
      const t = find(d, "tenants", l.tenant_id);
      const byPhone = p.payer_phone && t?.phone && last9(t.phone) === last9(p.payer_phone);
      const byName = words.length && words.some((w) => (t?.name || "").toLowerCase().includes(w));
      return byPhone || byName;
    }) || (tenantId && leaseChoices.length === 1 ? leaseChoices[0] : null);
    setDraft({
      lease_id: guess?.id || "", type: "rent", method: "M-Pesa",
      amount: p.amount, paid_on: p.paid_on || new Date().toLocaleDateString("en-CA"), paid_time: p.paid_time,
      reference: p.code, payer_name: p.payer_name, payer_phone: p.payer_phone, account_ref: p.account_ref, paid_to: p.paid_to,
      message: sms.trim(),
    });
    setErr("");
  };

  const duplicate = draft?.reference && d.payments.some((p) => (p.reference || "").toUpperCase() === draft.reference.toUpperCase());

  // How much is currently owed in the chosen category, and how far the draft amount goes past it.
  const draftLease = draft ? find(d, "leases", draft.lease_id) : null;
  const draftDue = draftLease
    ? Math.max(leaseStats(draftLease, d.payments, d.charges, d.write_offs).parts[draft.type || "rent"]?.balance ?? 0, 0)
    : 0;
  const excess = draftLease ? Number(draft.amount) - draftDue : 0;

  const saveDraft = async () => {
    if (!draft.lease_id || !draft.reference || !(Number(draft.amount) > 0)) return setErr("Pick a lease and check the transaction ID and amount.");
    if (excess > 0.004 && !(await ask(
      `This is ${money(excess)} more than the ${money(draftDue)} currently owed for ${typeLabel(draft.type)}.\nThe extra will be held as credit. Save anyway?`
    ))) return;
    setSaving(true);
    const row = { ...draft, paid_time: draft.paid_time || null };
    const { data: saved, error } = await supabase.from("payments").insert({ ...row, amount: Number(row.amount), reference: row.reference.toUpperCase() }).select().single();
    setSaving(false);
    if (error) return setErr(error.message);
    setSms(""); setDraft(null); setAdding(false); reload(); setReceipt(saved);
  };

  const payHead = ["Date paid", "Time", "Lease", "Paid by", "Phone", "For", "Amount", "Method", "Reference", "Bank"];
  const payRow = (p) => [p.paid_on, (p.paid_time || "").slice(0, 5), leaseName(d, find(d, "leases", p.lease_id)), p.payer_name, p.payer_phone, typeLabel(p.type || "rent"), p.amount, p.method, p.reference, p.reference ? (inStatement(p.reference) ? "Verified" : "Unverified") : ""];
  const exportLedger = () => downloadCsv(month === "all" ? "payments-ledger" : `payments-${month}`, [payHead, ...shown.map(payRow)]);
  const exportTenant = () => downloadCsv(`payments-${(tenant?.name || "tenant").replace(/[^\w]+/g, "-")}`, [payHead, ...tp.payments.map(payRow)]);

  const stmtLease = stmtId ? find(d, "leases", stmtId) : null;
  const stmt = useMemo(() => (stmtLease ? monthlyStatement(stmtLease, d) : null), [stmtLease, d]);
  const exportStatement = () => downloadCsv(`statement-${leaseName(d, stmtLease).replace(/[^\w]+/g, "-")}`, [
    ["Month", "Brought forward", "Billed", "Paid", "Written off", "Balance"],
    ...stmt.rows.map((r) => [r.month, r.bf, r.billed, r.paid, r.written, r.balance]),
  ]);
  const exportArrears = () => downloadCsv("arrears", [
    ["Lease", "Rent", "Water", "Garbage", "Other", "Owed", "Credit", "Net balance"],
    ...arrears.map((l) => [leaseName(d, l), l.parts.rent.balance, l.parts.water.balance, l.parts.garbage.balance, l.parts.other.balance, l.owed, l.credit, l.balance]),
  ]);

  const payActions = (p) => (
    <>
      <button className="link act" onClick={() => setReceipt(p)}>Receipt</button>
      <button className="link act" onClick={() => setStmtId(p.lease_id)}>Statement</button>
      <EditButton table="payments" row={p} fields={fields(opts(d.leases))} title="Edit payment" onDone={reload} />
      <DeleteButton table="payments" id={p.id} onDone={reload} onError={setErr} />
    </>
  );

  // Record-a-payment card, shared by the list view and the tenant page
  const recordCard = adding && (
    <div className="card">
      <div className="head"><h3>Record a payment{tenant ? ` for ${tenant.name}` : ""}</h3></div>

      <p className="sub">Paste the M-Pesa message. We'll pick out the transaction ID so it can be checked against the bank statement, and the payment lands on the tenant's page.</p>
      <textarea
        rows={3} value={sms} onChange={(e) => setSms(e.target.value)}
        placeholder="SGH7K2L9QX Confirmed. You have received Ksh15,000.00 from JOHN DOE 0712345678 on 17/11/26…"
        style={{ width: "100%", marginBottom: 8 }}
      />
      <button className="btn small" disabled={!sms.trim()} onClick={readMessage}>Read message</button>

      {draft && (
        <div className="pastegrid">
          <label className="wide">Lease
            <select value={draft.lease_id} onChange={(e) => setDraft({ ...draft, lease_id: e.target.value })}>
              <option value="">Select…</option>
              {opts(leaseChoices).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </label>
          <label>Payment for
            <select value={draft.type} onChange={(e) => setDraft({ ...draft, type: e.target.value })}>
              {PAY_TYPES.map((t) => <option key={t.value ?? t} value={t.value ?? t}>{t.label ?? t}</option>)}
            </select>
          </label>
          <label>Transaction ID
            <input value={draft.reference} onChange={(e) => setDraft({ ...draft, reference: e.target.value.toUpperCase() })} />
          </label>
          <label>Amount
            <input type="number" value={draft.amount} onChange={(e) => setDraft({ ...draft, amount: e.target.value })} />
          </label>
          <label>Date paid
            <input type="date" value={draft.paid_on} onChange={(e) => setDraft({ ...draft, paid_on: e.target.value })} />
          </label>
          <label>Time paid
            <input type="time" value={draft.paid_time || ""} onChange={(e) => setDraft({ ...draft, paid_time: e.target.value })} />
          </label>
          <label>Paid by
            <input value={draft.payer_name || ""} onChange={(e) => setDraft({ ...draft, payer_name: e.target.value })} />
          </label>
          <label>Phone number
            <input value={draft.payer_phone || ""} onChange={(e) => setDraft({ ...draft, payer_phone: e.target.value })} />
          </label>
          <label className="wide">Paid to
            <input value={draft.paid_to || ""} onChange={(e) => setDraft({ ...draft, paid_to: e.target.value })} />
          </label>
          <label>Account / reference given
            <input value={draft.account_ref || ""} onChange={(e) => setDraft({ ...draft, account_ref: e.target.value })} />
          </label>
          <div className="full">
            {!draft.payer_name && !draft.payer_phone && <p className="sub">This message doesn't say who paid, so choose the lease yourself.</p>}
            {!draft.reference && <p className="err">No transaction ID found. Type it in above.</p>}
            {duplicate && <p className="err">This transaction ID is already recorded.</p>}
            {draft.reference && (
              <p className="sub">
                Bank statement: {statement.length === 0
                  ? "no statement imported yet"
                  : inStatement(draft.reference) ? "✓ found, will show as Verified" : "not found yet, will show as Unverified"}
              </p>
            )}
            {draftLease && excess > 0.004 && (
              <p className="err">
                {money(excess)} more than the {money(draftDue)} owed for {typeLabel(draft.type)}.
                The extra will show as credit. Check the amount and the "Payment for" type.
              </p>
            )}
            {draftLease && draft.type === "water" && (
              <p className="sub">
                Water owed on this lease: {money(draftDue)}. This payment clears the oldest water bills first, and they show as Paid on the Water bills page.
              </p>
            )}
            <button className="btn" disabled={saving || duplicate} onClick={saveDraft}>{saving ? "Saving…" : "Save payment"}</button>
          </div>
        </div>
      )}

      <details style={{ marginTop: 16 }}>
        <summary>Enter manually instead</summary>
        <AddForm table="payments" button="Record payment" onDone={(saved) => { reload(); setAdding(false); if (saved) setReceipt(saved); }} fields={fields(opts(leaseChoices))} />
      </details>
    </div>
  );

  // =====================================================================================
  // TENANT PAGE: everything this tenant has paid, owes and is billed, in one place
  // =====================================================================================
  const tenantView = tenant && tp && (
    <>
      <button className="link back" onClick={closeTenant}>← All payments</button>

      <div className="pagehead">
        <div className="who">
          <span className="avatar" style={{ "--h": hue(tenant.name), width: 56, height: 56, fontSize: 18 }}>{initials(tenant.name)}</span>
          <div>
            <h2>{tenant.name}</h2>
            <p>{[tenant.phone, tenant.email].filter(Boolean).join(" · ") || "No contact details"}</p>
          </div>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {tp.payments.length > 0 && <button className="btn small" onClick={exportTenant}>Export CSV</button>}
          {canWrite("payments") && <button className="btn" onClick={() => setAdding((v) => !v)}>{adding ? "Close" : "+ Record payment"}</button>}
        </div>
      </div>

      {recordCard}
      {err && <p className="err">{err}</p>}

      <div className="kpis">
        <div className="kpi">
          <span>Total paid</span>
          <b>{money(tp.paid)}</b>
          <small>{tp.payments.length} {tp.payments.length === 1 ? "payment" : "payments"}</small>
        </div>
        <div className="kpi">
          <span>Total billed</span>
          <b>{money(tp.billed)}</b>
          <small>Rent, water, garbage and other</small>
        </div>
        <div className="kpi">
          <span>{tp.balance < -0.004 ? "Credit held" : "Balance owed"}</span>
          <b className={tp.balance > 0.004 ? "neg" : ""} style={tp.balance < -0.004 ? { color: "var(--brand)" } : undefined}>{money(Math.abs(tp.balance))}</b>
          <small>{tp.balance > 0.004 ? "Still to collect" : tp.balance < -0.004 ? "Reduces the next bill" : "Fully settled"}</small>
        </div>
        <div className="kpi">
          <span>Last payment</span>
          <b>{tp.payments[0] ? money(tp.payments[0].amount) : "–"}</b>
          <small>{tp.payments[0] ? `${fmt(tp.payments[0].paid_on)} · ${typeLabel(tp.payments[0].type || "rent")}` : "Nothing paid yet"}</small>
        </div>
      </div>

      <div className="card">
        <div className="head"><h3>Where the balance sits</h3></div>
        <p className="sub">A credit in one category does not reduce a debt in another.</p>
        <dl className="facts" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(110px, 1fr))" }}>
          {Object.entries(tp.parts).map(([k, n]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd className={n > 0 ? "neg" : ""} style={n > 0 ? { color: "var(--danger)" } : undefined}>{owedOrCredit(n)}</dd>
            </div>
          ))}
        </dl>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 14, paddingTop: 12, borderTop: "1px solid var(--line)" }}>
          {tp.per.map(({ lease }) => (
            <span key={lease.id} className="badge muted">
              {unitName(d, find(d, "units", lease.unit_id))} · {money(lease.rent)}/month · {activeIds.has(lease.id) ? "Active" : "Ended"}
            </span>
          ))}
          {tp.per.length === 0 && <span className="muted">This tenant has no lease yet.</span>}
        </div>
      </div>

      <div className="card">
        <div className="head"><h3>All payments <span className="count">{tp.payments.length}</span></h3></div>
        <DataTable
          rows={tp.payments}
          empty="This tenant hasn't paid anything yet."
          search={(p) => `${typeLabel(p.type || "rent")} ${p.reference || ""} ${p.method || ""} ${p.paid_on} ${p.payer_name || ""}`}
          cols={[
            ["Date paid", (p) => <div>{fmt(p.paid_on)}{p.paid_time && <small style={{ display: "block" }}>{p.paid_time.slice(0, 5)}</small>}</div>],
            ...(tp.leases.length > 1 ? [["Unit", (p) => unitName(d, find(d, "units", find(d, "leases", p.lease_id)?.unit_id))]] : []),
            ["For", (p) => <span className={`badge ${(p.type || "rent") === "rent" ? "ok" : "muted"}`}>{typeLabel(p.type || "rent")}</span>],
            ["Amount", (p) => {
              const payer = (p.payer_name || "").trim();
              const differs = payer && payer.toLowerCase() !== (tenant.name || "").trim().toLowerCase();
              return <div><b>{money(p.amount)}</b>{differs && <small style={{ display: "block" }}>Paid by {payer}{p.payer_phone ? " · " + p.payer_phone : ""}</small>}</div>;
            }],
            ["Method", (p) => p.method || <span className="muted">–</span>],
            ["Reference", (p) => p.reference || <span className="muted">–</span>],
            ["Bank", (p) => !p.reference
              ? <span className="muted">–</span>
              : inStatement(p.reference)
                ? <span className="badge ok">Verified</span>
                : <span className="badge muted">Unverified</span>],
          ]}
          actions={payActions}
        />
      </div>

      {tp.per.map(({ lease, stmt: s }) => (
        <div key={lease.id} className="card">
          <div className="head">
            <h3>Month by month{tp.per.length > 1 ? `: ${unitName(d, find(d, "units", lease.unit_id))}` : ""}</h3>
            <button className="link act" onClick={() => setStmtId(lease.id)}>Open statement</button>
          </div>
          <p className="sub">Newest first. A credit carries forward and reduces the next month's balance.</p>
          <DataTable rows={[...s.rows].reverse()} empty="No billed months yet." cols={stmtCols} />
        </div>
      ))}

      {tp.writeoffs.length > 0 && (
        <div className="card">
          <div className="head"><h3>Written off</h3></div>
          <DataTable
            rows={tp.writeoffs}
            empty="No write-offs."
            cols={[
              ["Date", (w) => fmt(w.created_at.slice(0, 10))],
              ["Amount", (w) => <span className="warn">{money(w.amount)}</span>],
              ["Note", (w) => w.note || <span className="muted">–</span>],
            ]}
            actions={(w) => <DeleteButton table="write_offs" id={w.id} onDone={reload} onError={setErr} warn="Restore this debt to the tenant?" />}
          />
        </div>
      )}
    </>
  );

  // =====================================================================================
  // LIST VIEW: ledger, arrears, write-offs for everyone
  // =====================================================================================
  const listView = (
    <>
      <div className="pagehead">
        <div>
          <h2>Payments</h2>
          <p>Record what tenants pay, see who owes, and click any tenant to see everything they've paid.</p>
        </div>
        {canWrite("payments") && <button className="btn" onClick={() => setAdding((v) => !v)}>{adding ? "Close" : "+ Record payment"}</button>}
      </div>

      <div className="kpis">
        <div className="kpi">
          <span>Collected this month</span>
          <b>{money(collected)}</b>
          <small>{ledger.filter((p) => p.paid_on.startsWith(thisMonth)).length} payments</small>
        </div>
        <div className="kpi">
          <span>Total owed</span>
          <b className={outstanding ? "neg" : ""}>{money(outstanding)}</b>
          <small>Across {inArrears.length} {inArrears.length === 1 ? "lease" : "leases"} in arrears</small>
        </div>
        <div className="kpi">
          <span>No debt</span>
          <b>{arrears.length - inArrears.length}</b>
          <small>Of {arrears.length} active leases</small>
        </div>
        <div className="kpi">
          <span>Written off</span>
          <b className={writtenOff ? "neg" : ""}>{money(writtenOff)}</b>
          <small>{d.write_offs.length} {d.write_offs.length === 1 ? "entry" : "entries"}</small>
        </div>
      </div>

      {recordCard}
      {err && <p className="err">{err}</p>}

      <div className="toolbar">
        <div className="seg" role="group" aria-label="Payments views">
          <button className={tab === "ledger" ? "on" : ""} onClick={() => setTab("ledger")}>Ledger<span className="n">{tenantsWithPayments}</span></button>
          <button className={tab === "arrears" ? "on" : ""} onClick={() => setTab("arrears")}>Arrears<span className="n">{inArrears.length}</span></button>
          <button className={tab === "writeoffs" ? "on" : ""} onClick={() => setTab("writeoffs")}>Write-offs<span className="n">{d.write_offs.length}</span></button>
        </div>
        {tab === "ledger" && (
          <>
            <select value={month} onChange={(e) => setMonth(e.target.value)} aria-label="Filter by month">
              <option value="all">All months</option>
              {months.map((m) => <option key={m} value={m}>{fmtMonth(m)}</option>)}
            </select>
            <button className="btn small" onClick={exportLedger}>Export CSV</button>
          </>
        )}
        {tab === "arrears" && <button className="btn small" onClick={exportArrears}>Export CSV</button>}
      </div>

      {tab === "ledger" && (
        <>
          <p className="sub">
            {month === "all" ? "All months" : fmtMonth(month)}: {tenantRows.length} {tenantRows.length === 1 ? "tenant" : "tenants"}, {shown.length} {shown.length === 1 ? "payment" : "payments"}, {money(shownTotal)} collected. Click a tenant to see every payment, receipt and statement.
          </p>
          <DataTable
            rows={tenantRows}
            empty={month === "all" ? "No payments recorded yet." : "No payments in this month."}
            search={(r) => `${leaseName(d, r.lease)} ${r.refs.join(" ")}`}
            cols={[
              ["Tenant", (r) => <Who d={d} lease={r.lease} onOpen={openTenant} />],
              ["Payments", (r) => r.count],
              ["Last payment", (r) => (
                <div>
                  {fmt(r.last.paid_on)}
                  <small style={{ display: "block" }}>{money(r.last.amount)} · {typeLabel(r.last.type || "rent")}</small>
                </div>
              )],
              ["Total paid", (r) => <b>{money(r.total)}</b>],
              ["Balance", (r) => (
                <>
                  {r.owed > 0.004 && <span className="badge bad">{money(r.owed)} owed</span>}{" "}
                  {r.credit > 0.004 && <span className="badge ok">{money(r.credit)} credit</span>}
                  {r.owed <= 0.004 && r.credit <= 0.004 && <span className="badge muted">Settled</span>}
                </>
              )],
            ]}
            actions={(r) => (
              <>
                {r.tenant_id && <button className="link act" onClick={() => openTenant(r.tenant_id)}>View payments</button>}
                <button className="link act" onClick={() => setStmtId(r.lease?.id)}>Statement</button>
              </>
            )}
          />
        </>
      )}

      {tab === "arrears" && (
        <>
          <p className="sub">Rent and garbage are billed monthly from each lease's start month. Water comes from the Water bills page. A credit in one column does not reduce a debt in another.</p>
          <DataTable
            rows={arrears}
            empty="No active leases yet."
            search={(l) => leaseName(d, l)}
            cols={[
              ["Tenant", (l) => <Who d={d} lease={l} onOpen={openTenant} />],
              ["Rent", (l) => owedOrCredit(l.parts.rent.balance)],
              ["Water", (l) => owedOrCredit(l.parts.water.balance)],
              ["Garbage", (l) => owedOrCredit(l.parts.garbage.balance)],
              ["Balance", (l) => (
                <>
                  {l.owed > 0.004 && <span className="badge bad">{money(l.owed)} owed</span>}{" "}
                  {l.credit > 0.004 && <span className="badge ok">{money(l.credit)} credit</span>}
                  {l.owed <= 0.004 && l.credit <= 0.004 && <span className="badge muted">Settled</span>}
                </>
              )],
            ]}
            actions={(l) => (
              <>
                <button className="link act" onClick={() => openTenant(l.tenant_id)}>Open</button>
                <button className="link act" onClick={() => setStmtId(l.id)}>Statement</button>
                {l.parts.rent.balance > 0 && canWrite("write_offs") && <button className="link" onClick={() => clearLoss(l)}>Clear &amp; incur loss</button>}
              </>
            )}
          />
        </>
      )}

      {tab === "writeoffs" && (
        <>
          <p className="sub">Rent debts the agency cleared and absorbed as a loss. Deleting one puts the debt back on the tenant.</p>
          <DataTable
            rows={d.write_offs}
            empty="No write-offs."
            cols={[
              ["Date", (w) => fmt(w.created_at.slice(0, 10))],
              ["Tenant", (w) => <Who d={d} lease={find(d, "leases", w.lease_id)} onOpen={openTenant} />],
              ["Amount", (w) => <span className="warn">{money(w.amount)}</span>],
              ["Note", (w) => w.note || <span className="muted">–</span>],
            ]}
            actions={(w) => <DeleteButton table="write_offs" id={w.id} onDone={reload} onError={setErr} warn="Restore this debt to the tenant?" />}
          />
        </>
      )}
    </>
  );

  return (
    <>
      <PasteMessage d={d} reload={reload} />
      {tenantId && tenant ? tenantView : listView}

      {stmtLease && stmt && (
        <Modal title="Monthly statement" onClose={() => setStmtId(null)}>
          <Who d={d} lease={stmtLease} />
          <div className="kpis" style={{ margin: "12px 0" }}>
            <div className="kpi"><span>Billed</span><b>{money(stmt.billed)}</b></div>
            <div className="kpi"><span>Paid</span><b>{money(stmt.paid)}</b></div>
            <div className="kpi">
              <span>{stmt.balance < -0.004 ? "Credit" : "Balance owed"}</span>
              <b className={stmt.balance > 0.004 ? "neg" : ""}>{money(Math.abs(stmt.balance))}</b>
            </div>
          </div>
          <p className="sub">Newest month first. A credit carries forward and reduces the next month's balance. Water, garbage and other charges are included in Billed.</p>
          <div style={{ marginBottom: 8 }}><button className="btn small" onClick={exportStatement}>Export CSV</button></div>
          <DataTable rows={[...stmt.rows].reverse()} empty="This lease has no billed months yet." cols={stmtCols} />
        </Modal>
      )}

      {receipt && <Receipt d={d} payment={receipt} onClose={() => setReceipt(null)} />}
    </>
  );
}