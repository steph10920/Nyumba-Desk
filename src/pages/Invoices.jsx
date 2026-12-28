import { useState } from "react";
import { Modal } from "../components/ui";
import { find, leaseName, money, monthlyStatement, thisMonth } from "../utils";

const LINES = [["rent", "Rent"], ["water", "Water"], ["garbage", "Garbage"], ["other", "Other charges"]];

// One invoice per tenant per month, worked out from rent, bills and payments
export default function Invoices({ d }) {
  const [month, setMonth] = useState(thisMonth);
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(null);
  const company = d.workspace_settings?.[0]?.company_name || "Nyumba Hub";

  const invoices = d.leases.flatMap((lease) => {
    const rows = monthlyStatement(lease, d).rows;
    const i = rows.findIndex((r) => r.month === month);
    if (i < 0) return [];
    const tenant = find(d, "tenants", lease.tenant_id);
    const number = `INV-${month.replace("-", "")}-${String(lease.id).slice(0, 4).toUpperCase()}`;
    return [{ lease, tenant, number, name: leaseName(d, lease), row: rows[i], brought: rows[i - 1]?.balance || 0 }];
  }).filter((v) => `${v.name} ${v.number}`.toLowerCase().includes(search.toLowerCase()));

  // Payment details entered on the tenant's property
  const payTo = (v) => find(d, "properties", find(d, "units", v.lease.unit_id)?.property_id)?.pay_details;

  const whatsapp = (v) => {
    const lines = LINES.filter(([k]) => v.row[k]).map(([k, label]) => `${label}: ${money(v.row[k])}`);
    const text = [`${company}: invoice ${v.number}`, v.name, ...lines, `Brought forward: ${money(v.brought)}`, `Paid: ${money(v.row.paid)}`, `Balance due: ${money(v.row.balance)}`, payTo(v) ? `How to pay: ${payTo(v)}` : ""].join("\n");
    let phone = String(v.tenant?.phone || "").replace(/\D/g, "");
    if (phone.startsWith("0")) phone = "254" + phone.slice(1);
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(text)}`, "_blank");
  };

  return (
    <>
      <div className="pagehead"><div><h2>Invoices</h2><p>{invoices.length} for this month</p></div></div>
      <div className="toolbar">
        <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} aria-label="Month" />
        <input placeholder="Search tenant or house…" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>
      <div className="card">
        {invoices.length === 0 && <p>No invoices for this month.</p>}
        {invoices.map((v) => (
          <button key={v.lease.id} type="button" className="rowlink" onClick={() => setOpen(v)}>
            <span>{v.name}<small className="inv-no">{v.number}</small></span>
            <b>{money(v.row.balance)}</b>›
          </button>
        ))}
      </div>
      {open && (
        <Modal title="Invoice" onClose={() => setOpen(null)}>
          <div className="receipt">
            <p className="receipt-brand">{company}</p>
            <p>{open.number} · {open.row.month}</p>
            <p><b>{open.name}</b></p>
            {LINES.filter(([k]) => open.row[k]).map(([k, label]) => <p className="row" key={k}><span>{label}</span><span>{money(open.row[k])}</span></p>)}
            <p className="row"><span>Brought forward</span><span>{money(open.brought)}</span></p>
            <p className="row"><span>Paid this month</span><span>- {money(open.row.paid)}</span></p>
            {open.row.written > 0 && <p className="row"><span>Written off</span><span>- {money(open.row.written)}</span></p>}
            <p className="row"><b>Balance due</b><b>{money(open.row.balance)}</b></p>
            {payTo(open) && <p><b>How to pay:</b> {payTo(open)}</p>}
          </div>
          <button type="button" className="btn" onClick={() => window.print()}>Print or save PDF</button>
          <button type="button" className="btn" onClick={() => whatsapp(open)}>Send on WhatsApp</button>
        </Modal>
      )}
    </>
  );
}
