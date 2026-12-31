// Sends rent reminders and adds late fees. Deploy with --no-verify-jwt; the cron secret protects it.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const env = (k: string) => Deno.env.get(k) ?? "";
const sum = (rows: any[] | null) => (rows ?? []).reduce((t, x) => t + Number(x.amount), 0);

const billed = (l: any, start: Date, months: number, field: string) => Array.from({ length: months }, (_, i) => {
  const month = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + i, 1)).toISOString().slice(0, 7);
  if (field === "rent" && l.next_rent_from && month >= l.next_rent_from) return Number(l.next_rent);
  return Number(((l.rent_history ?? []).find((h: any) => month < h.before) ?? l)[field] || 0);
}).reduce((a, b) => a + b, 0);

Deno.serve(async (req) => {
  if (!env("CRON_SECRET") || req.headers.get("x-cron-secret") !== env("CRON_SECRET")) return new Response("Forbidden", { status: 403 });
  const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"));
  const today = new Date(new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Nairobi" })); // midnight UTC of the Kenyan date
  const month = today.toISOString().slice(0, 7);
  const done = { reminders: 0, fees: 0, failed: 0 };

  // Claims a job; false means it was already done
  const claim = async (lease_id: string, period: string, kind: string) => !(await db.from("job_log").insert({ lease_id, period, kind })).error;

  // Rent still owed, counting months up to and including the given date
  const owed = async (l: any, upTo: Date) => {
    const start = new Date(l.bill_from || l.start_date || l.created_at);
    const end = l.end_date && new Date(l.end_date) < upTo ? new Date(l.end_date) : upTo;
    const months = Math.max((end.getUTCFullYear() - start.getUTCFullYear()) * 12 + end.getUTCMonth() - start.getUTCMonth() + 1, 0);
    const [pays, offs] = await Promise.all([
      db.from("payments").select("type, amount").eq("lease_id", l.id),
      db.from("write_offs").select("amount").eq("lease_id", l.id),
    ]);
    if (pays.error || offs.error) throw new Error("Could not read payments");
    return billed(l, start, months, "rent") - sum(pays.data.filter((p) => (p.type || "rent") === "rent")) - sum(offs.data);
  };

  const { data: rules } = await db.from("automation_settings").select("*");
  const senders = env("REMINDER_OWNER_IDS").split(",").map((s) => s.trim());

  for (const r of rules ?? []) {
    const { data: leases } = await db.from("leases").select("*").eq("owner_id", r.owner_id).eq("status", "active");
    for (const l of leases ?? []) {
      try {
        // Due dates of this month and next, so a reminder can fall in the month before
        for (const ahead of [0, 1]) {
          const due = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + ahead, r.due_day));
          const period = due.toISOString().slice(0, 7);
          const diff = Math.round((today.getTime() - due.getTime()) / 86400000);
          const kind = diff === -r.days_before ? "before" : diff === r.days_after ? "after" : "";
          if (!r.reminders || !kind || !senders.includes(r.owner_id)) continue;
          const amount = await owed(l, due);
          if (amount <= 0.5) continue;
          const { data: t } = await db.from("tenants").select("name, phone").eq("id", l.tenant_id).single();
          let to = String(t?.phone ?? "").replace(/\D/g, "");
          if (to.startsWith("0")) to = "254" + to.slice(1);
          if (to.length < 11 || !(await claim(l.id, period, kind))) continue;
          const res = await fetch(`https://graph.facebook.com/${env("WA_API_VERSION")}/${env("WA_PHONE_ID")}/messages`, {
            method: "POST",
            headers: { Authorization: `Bearer ${env("WA_TOKEN")}`, "Content-Type": "application/json" },
            body: JSON.stringify({ messaging_product: "whatsapp", to, type: "template", template: { name: "rent_reminder", language: { code: "en" },
              components: [{ type: "body", parameters: [t!.name, Math.round(amount).toLocaleString("en-KE"), due.toISOString().slice(0, 10)].map((text) => ({ type: "text", text: String(text) })) }] } }),
          });
          res.ok ? done.reminders++ : done.failed++;
        }

        const lateFrom = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), r.due_day + r.grace_days);
        if (r.late_fees && r.fee > 0 && today.getTime() > lateFrom && (await owed(l, today)) > 0.5) {
          const amount = r.fee_is_percent ? Math.round(Number(l.rent) * r.fee) / 100 : Number(r.fee);
          if (!(await claim(l.id, month, "late_fee"))) continue;
          const { error } = await db.from("charges").insert({ owner_id: r.owner_id, lease_id: l.id, type: "other", period: month, amount, note: "Late fee" });
          if (error) {
            await db.from("job_log").delete().match({ lease_id: l.id, period: month, kind: "late_fee" }); // try again tomorrow
            done.failed++;
          } else done.fees++;
        }
      } catch (_e) {
        done.failed++;
      }
    }
  }
  return new Response(JSON.stringify(done), { headers: { "Content-Type": "application/json" } });
});
