import { useState } from "react";
import { Modal } from "./ui";
import { typeLabel } from "../fields";
import { sendPdf } from "../invoicePdf";
import { find, leaseStats, money, unitName } from "../utils";

export default function Receipt({ d, payment, onClose }) {
  const [err, setErr] = useState("");
  const lease = find(d, "leases", payment.lease_id);
  const tenant = find(d, "tenants", lease?.tenant_id);
  const unit = find(d, "units", lease?.unit_id);
  const property = find(d, "properties", unit?.property_id);
  const cfg = d.workspace_settings?.[0] || {};
  // A payment saved a moment ago may not have been reloaded yet
  const payments = d.payments.some((p) => p.id === payment.id) ? d.payments : [...d.payments, payment];
  const { balance } = lease ? leaseStats(lease, payments, d.charges, d.write_offs) : { balance: 0 };
  const standing = balance > 0 ? `${money(balance)} owed` : balance < 0 ? `${money(-balance)} paid ahead` : "Nothing owed";
  const date = (x) => new Date(x).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  const inv = {
    title: "Rent receipt",
    number: `RCT-${String(payment.id).slice(0, 8).toUpperCase()}`,
    meta: [["Receipt no", `RCT-${String(payment.id).slice(0, 8).toUpperCase()}`], ["Date paid", date(payment.paid_on)]],
    to: [tenant?.name || "-", unitName(d, unit), tenant?.phone].filter(Boolean),
    from: [cfg.company_name || "Nyumba Desk", property?.name, property?.address, cfg.contact_phone].filter(Boolean),
    pay: [`Method: ${payment.method || "-"}`, `Reference: ${payment.reference || "-"}`],
    totalLabel: "Amount paid",
    total: money(payment.amount),
    items: [[typeLabel(payment.type || "rent"), money(payment.amount)]],
    after: [],
    note: `Received with thanks. Account balance after this payment: ${standing}.`,
  };
  const block = (title, lines) => <div><h4>{title}</h4>{lines.map((l, i) => <p key={i}>{l}</p>)}</div>;
  const send = () => sendPdf(inv, tenant?.phone).catch((e) => setErr(`Could not make the PDF: ${e.message}`));
  return (
    <Modal title="Receipt" onClose={onClose}>
      <div className="receipt invoice">
        <header>
          <h2>{inv.title}</h2>
          <dl>{inv.meta.flatMap(([k, v]) => [<dt key={k}>{k}</dt>, <dd key={v}>{v}</dd>])}</dl>
        </header>
        <div className="inv-two">{block("Tenant", inv.to)}{block("From", inv.from)}</div>
        <div className="inv-two">
          {block("Payment details", inv.pay)}
          <div className="inv-total"><h4>{inv.totalLabel}</h4><b>{inv.total}</b></div>
        </div>
        <table>
          <thead><tr><th>Description</th><th>Amount</th></tr></thead>
          <tbody>{inv.items.map(([l, a]) => <tr key={l}><td>{l}</td><td>{a}</td></tr>)}</tbody>
          <tfoot><tr><td>{inv.totalLabel}</td><td>{inv.total}</td></tr></tfoot>
        </table>
        <p className="inv-note">{inv.note}</p>
      </div>
      <button type="button" className="btn" onClick={send}>Send PDF</button>
      <button type="button" className="btn" onClick={() => window.print()}>Print</button>
      {err && <p className="err">{err}</p>}
    </Modal>
  );
}
