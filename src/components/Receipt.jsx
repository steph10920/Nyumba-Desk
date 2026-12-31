import { Modal } from "./ui";
import { typeLabel } from "../fields";
import { find, leaseStats, money, unitName } from "../utils";

import { sendWhatsApp } from "../whatsapp";

export default function Receipt({ d, payment, onClose }) {
  const lease = find(d, "leases", payment.lease_id);
  const tenant = find(d, "tenants", lease?.tenant_id);
  const unit = find(d, "units", lease?.unit_id);
  const { balance } = lease ? leaseStats(lease, d.payments, d.charges, d.write_offs) : { balance: 0 };
  const rows = [
    ["Receipt no.", payment.id.slice(0, 8).toUpperCase()],
    ["Date paid", payment.paid_on],
    ["Received from", tenant?.name || "–"],
    ["Property / unit", unitName(d, unit)],
    ["Amount", money(payment.amount)],
    ["Payment for", typeLabel(payment.type || "rent")],
    ["Method", payment.method || "–"],
    ["Reference", payment.reference || "–"],
    ["Lease balance after payment", balance > 0 ? `${money(balance)} owed` : balance < 0 ? `${money(-balance)} ahead` : "Settled"],
  ];
  return (
    <Modal title="Rent receipt" onClose={onClose}>
      <div className="receipt">
        <img className="logo receipt-logo" src="./logo.png" alt="" />
        <p className="receipt-brand">{d.workspace_settings?.[0]?.company_name || "Nyumba Desk"}</p>
        <h3>Rent receipt</h3>
        <dl>{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      </div>
      <button className="btn" onClick={() => window.print()}>Print receipt</button>
      <button className="btn" onClick={() => sendWhatsApp(tenant?.phone, [`${d.workspace_settings?.[0]?.company_name || "Nyumba Desk"}: payment receipt`, ...rows.map(([k, v]) => `${k}: ${v}`)])}>Send on WhatsApp</button>
    </Modal>
  );
}