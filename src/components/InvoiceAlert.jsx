import { Capacitor } from "@capacitor/core";
import { useEffect, useState } from "react";
import { supabase } from "../supabase";
import { usePerms } from "../permissions";
import { leaseStats } from "../utils";

const key = (t) => `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}`;
const label = (t) => t.toLocaleDateString("en-GB", { day: "numeric", month: "short" });

// Phone notification at 9am, a few days before each of the next six due dates
async function schedule(dueDay, before) {
  if (!Capacitor.isNativePlatform()) return;
  const { LocalNotifications } = await import("@capacitor/local-notifications");
  if ((await LocalNotifications.requestPermissions()).display !== "granted") return;
  const now = new Date();
  const all = Array.from({ length: 7 }, (_, i) => {
    const due = new Date(now.getFullYear(), now.getMonth() + i, dueDay);
    const at = new Date(due.getFullYear(), due.getMonth(), due.getDate() - before, 9);
    return { id: 9001 + i, title: "Send rent invoices", body: `Rent is due on ${label(due)}.`, schedule: { at, allowWhileIdle: true } };
  });
  await LocalNotifications.cancel({ notifications: all.map(({ id }) => ({ id })) });
  await LocalNotifications.schedule({ notifications: all.filter((n) => n.schedule.at > now) });
}

export default function InvoiceAlert({ d, go }) {
  const { canWrite } = usePerms();
  const allowed = canWrite("payments");
  const [cfg, setCfg] = useState(null);
  const [sent, setSent] = useState([]);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const dueDay = cfg?.due_day || 5, before = cfg?.days_before ?? 3;
  const due = new Date(now.getFullYear(), now.getMonth() + (now.getDate() > dueDay ? 1 : 0), dueDay);
  const month = key(due);
  useEffect(() => {
    supabase.from("automation_settings").select("due_day, days_before").maybeSingle().then(({ data }) => setCfg(data || {}));
  }, []);
  useEffect(() => {
    supabase.from("invoice_sent").select("lease_id").eq("month", month).then(({ data }) => setSent((data || []).map((r) => r.lease_id)));
  }, [month]);
  useEffect(() => {
    if (cfg && allowed) schedule(dueDay, before).catch(() => {});
  }, [cfg, allowed, dueDay, before]);
  if (!cfg || !allowed || Math.round((due - today) / 864e5) > before) return null;
  const waiting = d.leases.filter((l) => l.status === "active" && !sent.includes(l.id)
    && leaseStats(l, d.payments, d.charges, d.write_offs, due).balance > 0).length;
  if (!waiting) return null;
  const open = () => { sessionStorage.setItem("invoiceMonth", month); go("invoices"); };
  return (
    <div className="card late">
      <p className="row">
        <span>🔔 Rent is due on {label(due)}: <b>{waiting} invoice{waiting === 1 ? "" : "s"}</b> to send</span>
        <button type="button" className="btn small" onClick={open}>Send invoices</button>
      </p>
    </div>
  );
}
