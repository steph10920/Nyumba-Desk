import { useCallback, useEffect, useState } from "react";
import { supabase } from "../supabase";
import { Modal } from "../components/ui";
import { payLines } from "../payment";
import { sendPdf } from "../invoicePdf";
import { OLD_NOTE } from "../components/OldArrears";
import { sendWhatsApp } from "../whatsapp";
import { find, money, monthlyStatement, thisMonth, unitName } from "../utils";

const LINES = [["rent", "Rent"], ["water", "Water"], ["garbage", "Garbage"], ["other", "Other charges"]];
const monthName = (m) => new Date(`${m}-01`).toLocaleDateString("en-GB", { month: "long", year: "numeric" });

// One invoice per tenant per month. A charge that is zero is left off.
export default function Invoices({ d }) {
  const [month, setMonth] = useState(thisMonth);
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(null);
  const [sent, setSent] = useState([]);
  const [unsentOnly, setUnsentOnly] = useState(false);
  const [err, setErr] = useState("");

  const loadSent = useCallback(async () => {
    const { data, error } = await supabase.from("invoice_sent").select("lease_id").eq("month", month);
    if (error) setErr(error.message); else { setSent(data.map((r) => r.lease_id)); setErr(""); }
  }, [month]);
  useEffect(() => { loadSent(); }, [loadSent]);
  const mark = async (id, yes) => {
    const { error } = yes
      ? await supabase.from("invoice_sent").upsert({ lease_id: id, month })
      : await supabase.from("invoice_sent").delete().eq("lease_id", id).eq("month", month);
    if (error) setErr(error.message); else loadSent();
  };
  const company = d.workspace_settings?.[0]?.company_name || "Nyumba Desk";

  // Rent can be invoiced a month before it falls due
  const today = new Date();
  const upTo = new Date(today.getFullYear(), today.getMonth() + 2, 0); // last day of next month
  const lastMonth = upTo.toLocaleDateString("en-CA").slice(0, 7);
  const invoices = d.leases.flatMap((lease) => {
    if (month > thisMonth() && lease.status !== "active") return [];
    const rows = monthlyStatement(lease, d, upTo).rows;
    const i = rows.findIndex((r) => r.month === month);
    if (i < 0) return [];
    const row = rows[i];
    const unit = find(d, "units", lease.unit_id);
    const property = find(d, "properties", unit?.property_id);
    const tenant = find(d, "tenants", lease.tenant_id);
    const water = d.charges.find((c) => c.lease_id === lease.id && c.type === "water" && c.period === month && c.curr_reading != null);
    const brought = rows[i - 1]?.balance || 0;
    // Each entry is [label, amount]; only the ones that apply are listed
    // Arrears from before the app was used get their own line
    const old = d.charges.filter((c) => c.lease_id === lease.id && c.note === OLD_NOTE && c.period === month).reduce((t, c) => t + Number(c.amount), 0);
    const items = LINES.map(([k, label]) => [k === "water" && water ? `Water (${water.prev_reading} to ${water.curr_reading})` : label, k === "other" ? row[k] - old : row[k]]).filter(([, n]) => n);
    if (old) items.push(["Arrears from before", old]);
    const after = [
      brought > 0 && ["Arrears brought forward", brought],
      brought < 0 && ["Credit brought forward", brought],
      row.paid > 0 && ["Paid this month", -row.paid],
      row.written > 0 && ["Written off", -row.written],
    ].filter(Boolean);
    const number = `INV-${month.replace("-", "")}-${String(lease.id).slice(0, 4).toUpperCase()}`;
    const house = unitName(d, unit);
    return [{ id: lease.id, number, tenant, property, house, items, after, balance: row.balance, pay: payLines(property, unit?.name) }];
  }).filter((v) => `${v.tenant?.name} ${v.house} ${v.number}`.toLowerCase().includes(search.toLowerCase()))
    // House order: H1, H2 ... H10, H11
    .sort((a, b) => a.house.localeCompare(b.house, undefined, { numeric: true, sensitivity: "base" }));

  const [dueDay, setDueDay] = useState(5);
  useEffect(() => {
    supabase.from("automation_settings").select("due_day").maybeSingle().then(({ data }) => data && setDueDay(data.due_day));
  }, []);
  const day = (date) => date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  // Everything printed on one invoice, shared by the screen and the PDF
  const sheet = (v) => {
    const cfg = d.workspace_settings?.[0] || {};
    const [y, m] = month.split("-");
    return {
      number: v.number, issued: day(new Date()), due: day(new Date(+y, +m - 1, dueDay)),
      to: [v.tenant?.name, v.house, v.tenant?.phone].filter(Boolean),
      from: [company, v.property?.name, v.property?.address, cfg.contact_phone].filter(Boolean),
      pay: v.pay, items: v.items.map(([l, n]) => [l, money(n)]), after: v.after.map(([l, n]) => [l, money(n)]),
      totalLabel: total(v)[0], total: money(total(v)[1]),
    };
  };
  const pdfOut = async (v) => {
    try { if (await sendPdf(sheet(v))) mark(v.id, true); } catch (e) { setErr(`Could not make the PDF: ${e.message}`); }
  };

  const total = (v) => (v.balance < 0 ? ["Credit in your favour", -v.balance] : ["Total due", v.balance]);
  const whatsapp = (v) => { mark(v.id, true); sendWhatsApp(v.tenant?.phone, [
    `*${company}*`, `Invoice ${v.number}, ${monthName(month)}`, `Tenant: ${v.tenant?.name}`, `House: ${v.house}`, v.property?.address,
    " ", ...[...v.items, ...v.after].map(([label, n]) => `${label}: ${money(n)}`), `*${total(v)[0]}: ${money(total(v)[1])}*`,
    v.pay.length && " ", v.pay.length && "How to pay:", ...v.pay,
  ]); };

  return (
    <>
      <div className="pagehead"><div><h2>Invoices</h2><p>{invoices.filter((v) => sent.includes(v.id)).length} of {invoices.length} sent</p></div></div>
      <div className="toolbar">
        <input type="month" max={lastMonth} value={month} onChange={(e) => setMonth(e.target.value)} aria-label="Month" />
        <input placeholder="Search tenant or house…" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>
      <label className="remember"><input type="checkbox" checked={unsentOnly} onChange={(e) => setUnsentOnly(e.target.checked)} /> Show only those not sent</label>
      {err && <p className="err">{err}</p>}
      <div className="card">
        {invoices.length === 0 && <p>{month > lastMonth ? "Invoices can be made up to next month." : "No invoices for this month."}</p>}
        {invoices.filter((v) => !unsentOnly || !sent.includes(v.id)).map((v) => (
          <div className="runrow" key={v.id}>
            <input type="checkbox" checked={sent.includes(v.id)} onChange={(e) => mark(v.id, e.target.checked)} aria-label={`Sent to ${v.tenant?.name}`} />
            <button type="button" className="rowlink" onClick={() => setOpen(v)}>
              <span>{v.tenant?.name}<small className="inv-no">{v.house} · {v.number}</small></span>
              <b>{money(v.balance)}</b>
            </button>
            <button type="button" className="btn small" onClick={() => whatsapp(v)}>WhatsApp</button>
          </div>
        ))}
      </div>
      {open && (
        <Modal title="Invoice" onClose={() => setOpen(null)}>
          {(() => {
            const inv = sheet(open);
            const block = (title, lines) => <div><h4>{title}</h4>{lines.map((l, i) => <p key={i}>{l}</p>)}</div>;
            const rows = [...inv.items, ...inv.after];
            return (
              <>
                <div className="receipt invoice">
                  <header>
                    <h2>Rent invoice</h2>
                    <dl><dt>Invoice no</dt><dd>{inv.number}</dd><dt>Issued</dt><dd>{inv.issued}</dd><dt>Due date</dt><dd>{inv.due}</dd></dl>
                  </header>
                  <div className="inv-two">{block("Tenant", inv.to)}{block("From", inv.from)}</div>
                  <div className="inv-two">
                    {inv.pay.length ? block("Payment details", inv.pay) : <div />}
                    <div className="inv-total"><h4>{inv.totalLabel}</h4><b>{inv.total}</b></div>
                  </div>
                  <table>
                    <thead><tr><th>Description</th><th>Amount</th></tr></thead>
                    <tbody>{rows.map(([label, amount]) => <tr key={label}><td>{label}</td><td>{amount}</td></tr>)}</tbody>
                    <tfoot><tr><td>{inv.totalLabel}</td><td>{inv.total}</td></tr></tfoot>
                  </table>
                  <p className="inv-note">Please pay by {inv.due}. Use the payment details above and keep your confirmation message.</p>
                </div>
                <button type="button" className="btn" onClick={() => pdfOut(open)}>Send or download PDF</button>
                <button type="button" className="btn" onClick={() => whatsapp(open)}>Send as WhatsApp text</button>
                <button type="button" className="btn" onClick={() => window.print()}>Print</button>
                {err && <p className="err">{err}</p>}
              </>
            );
          })()}
        </Modal>
      )}
    </>
  );
}
