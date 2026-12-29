import { payLines } from "../payment";
import { useEffect, useState } from "react";
import { supabase } from "../supabase";
import { sendWhatsApp } from "../whatsapp";
import { find, leaseName, leaseStats, money, rateAt, thisMonth } from "../utils";

// Tenants who are behind. Until the 5th, this month's rent is not yet late.
export function lateTenants(d, dueDay = 5) {
  const early = new Date().getDate() <= dueDay;
  return d.leases.filter((l) => l.status === "active").map((l) => {
    const balance = leaseStats(l, d.payments, d.charges, d.write_offs).balance;
    return { l, late: balance - (early ? Number(rateAt(l, thisMonth()).rent || 0) + Number(rateAt(l, thisMonth()).garbage_fee || 0) : 0) };
  }).filter((x) => x.late > 0.5).sort((a, b) => b.late - a.late);
}

export default function LateAlert({ d, go }) {
  const [dueDay, setDueDay] = useState(5);
  // The day set under Settings; 5 until one is saved
  useEffect(() => {
    supabase.from("automation_settings").select("due_day").maybeSingle().then(({ data }) => data && setDueDay(data.due_day));
  }, []);
  const late = lateTenants(d, dueDay);
  if (!late.length) return null;
  return (
    <details className="card late">
      <summary>⚠ {late.length} late {late.length === 1 ? "payment" : "payments"}: {money(late.reduce((t, x) => t + x.late, 0))}</summary>
      {late.map(({ l, late: amount }) => {
        const tenant = find(d, "tenants", l.tenant_id);
        const unit = find(d, "units", l.unit_id);
        const how = payLines(find(d, "properties", unit?.property_id), unit?.name);
        const notice = () => sendWhatsApp(tenant?.phone, [`Dear ${tenant?.name},`, `Your balance of ${money(amount)} is overdue. Please pay as soon as you can, or contact us.`, how.length && "How to pay:", ...how, d.workspace_settings?.[0]?.company_name]);
        return (
          <p className="row" key={l.id}>
            <span>{leaseName(d, l)} · <b>{money(amount)}</b></span>
            <button type="button" className="link" onClick={notice}>WhatsApp</button>
          </p>
        );
      })}
      <button type="button" className="btn small" onClick={() => go("reminders")}>Send reminders</button>
    </details>
  );
}
