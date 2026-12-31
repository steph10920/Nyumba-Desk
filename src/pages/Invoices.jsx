import { useCallback, useEffect, useState } from "react";
import { supabase } from "../supabase";
import { Modal } from "../components/ui";
import { payLines } from "../payment";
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
  const company = d.workspace_settings?.[0]?.company_name || "Nyumba Hub";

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
    const items = LINES.filter(([k]) => row[k]).map(([k, label]) => [k === "water" && water ? `Water (${water.prev_reading} to ${water.curr_reading})` : label, row[k]]);
    const after = [
      brought > 0 && ["Arrears brought forward", brought],
      brought < 0 && ["Credit brought forward", brought],
      row.paid > 0 && ["Paid this month", -row.paid],
      row.written > 0 && ["Written off", -row.written],
    ].filter(Boolean);
    const number = `INV-${month.replace("-", "")}-${String(lease.id).slice(0, 4).toUpperCase()}`;
    const house = unitName(d, unit);
    return [{ id: lease.id, number, tenant, property, house, items, after, balance: row.balance, pay: payLines(property, unit?.name) }];
  }).filter((v) => `${v.tenant?.name} ${v.house} ${v.number}`.toLowerCase().includes(search.toLowerCase()));

  const total = (v) => (v.balance < 0 ? ["Credit in your favour", -v.balance] : ["Total due", v.balance]);
  const whatsapp = (v) => { mark(v.id, true); sendWhatsApp(v.tenant?.phone, [
    `*${company}*`, `Invoice ${v.number}, ${monthName(month)}`, `Tenant: ${v.tenant?.name}`, `House: ${v.house}`, v.property?.address,
    " ", ...[...v.items, ...v.after].map(([label, n]) => `${label}: ${money(n)}`), `*${total(v)[0]}: ${money(total(v)[1])}*`,
    v.pay.length && " ", v.pay.length && "How to pay:", ...v.pay,
  ]); };
  const line = ([label, n]) => <p className="row" key={label}><span>{label}</span><span>{money(n)}</span></p>;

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
          <div className="receipt">
            <p className="receipt-brand">{company}</p>
            <p><b>{open.property?.name}</b>{open.property?.address && <><br />{open.property.address}</>}</p>
            <p>{open.number} · {monthName(month)}<br />Tenant: <b>{open.tenant?.name}</b><br />House: {open.house}</p>
            <hr />
            {open.items.map(line)}
            {open.after.map(line)}
            <hr />
            <p className="row"><b>{total(open)[0]}</b><b>{money(total(open)[1])}</b></p>
            {open.pay.length > 0 && <p><b>How to pay</b>{open.pay.map((l) => <span key={l}><br />{l}</span>)}</p>}
          </div>
          <button type="button" className="btn" onClick={() => window.print()}>Print or save PDF</button>
          <button type="button" className="btn" onClick={() => whatsapp(open)}>Send on WhatsApp</button>
        </Modal>
      )}
    </>
  );
}
