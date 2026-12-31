// Supabase Edge Function: receives IntaSend payment webhooks and records completed payments.
// Deploy WITHOUT JWT verification: IntaSend calls it directly. The webhook "challenge" identifies and protects each workspace.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const ok = () => new Response("ok", { status: 200 });
const billed = (l: any, start: Date, months: number, field: string) => Array.from({ length: months }, (_, i) => {
  const month = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + i, 1)).toISOString().slice(0, 7);
  if (field === "rent" && l.next_rent_from && month >= l.next_rent_from) return Number(l.next_rent);
  return Number(((l.rent_history ?? []).find((h: any) => month < h.before) ?? l)[field] || 0);
}).reduce((a, b) => a + b, 0);

const round2 = (n: number) => Math.round(n * 100) / 100;
const ORDER = ["rent", "garbage", "water", "other"];

// What the tenant still owes on a lease, by type (same rules as the website)
function balances(l: any, pays: any[], bills: any[], writeOffs: any[]) {
  const start = new Date(l.bill_from || l.start_date || l.created_at);
  const now = new Date();
  const end = l.end_date && new Date(l.end_date) < now ? new Date(l.end_date) : now;
  const months = Math.max((end.getFullYear() - start.getFullYear()) * 12 + end.getMonth() - start.getMonth() + 1, 0);
  const sum = (rows: any[]) => rows.reduce((t, x) => t + Number(x.amount), 0);
  const paid = (t: string) => sum(pays.filter((p) => (p.type || "rent") === t));
  return {
    rent: billed(l, start, months, "rent") - paid("rent") - sum(writeOffs),
    garbage: billed(l, start, months, "garbage_fee") + sum(bills.filter((c) => c.type === "garbage")) - paid("garbage"),
    water: sum(bills.filter((c) => c.type === "water")) - paid("water"),
    other: sum(bills.filter((c) => c.type === "other")) - paid("other"),
  } as Record<string, number>;
}

// Pays off rent first, then garbage, water and other. Anything left over counts as rent paid in advance.
function allocate(amount: number, bal: Record<string, number>) {
  const out: { type: string; amount: number }[] = [];
  let left = amount;
  for (const t of ORDER) {
    const take = Math.min(Math.max(bal[t], 0), left);
    if (take > 0.004) { out.push({ type: t, amount: round2(take) }); left -= take; }
  }
  if (left > 0.004) {
    const rent = out.find((x) => x.type === "rent");
    if (rent) rent.amount = round2(rent.amount + left); else out.push({ type: "rent", amount: round2(left) });
  }
  return out;
}

Deno.serve(async (req) => {
  try {
    if (req.method !== "POST") return ok();
    const b = await req.json();
    const challenge = String(b.challenge ?? "");
    if (challenge.length < 20) return new Response("Forbidden", { status: 403 });

    const svc = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data: ws } = await svc.from("workspace_secrets").select("owner_id").eq("mpesa_key", challenge).maybeSingle();
    if (!ws) return new Response("Forbidden", { status: 403 });
    const owner = ws.owner_id;

    if (String(b.state ?? "").toUpperCase() !== "COMPLETE") return ok(); // only completed payments count

    const invoice = String(b.invoice_id ?? "");
    const amount = Number(b.value);
    const apiRef = String(b.api_ref ?? "").trim();
    if (!invoice || !(amount > 0)) return ok();
    const paidOn = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Nairobi" }); // YYYY-MM-DD in Kenya

    // Record the notification first. A repeat of the same payment is ignored.
    const { error: insErr } = await svc.from("mpesa_payments").insert({
      owner_id: owner, trans_id: invoice, amount, account_ref: apiRef || null, msisdn: b.account ? String(b.account) : null,
      paid_on: paidOn, paid_at: new Date().toISOString(), status: "unmatched",
    });
    if (insErr) return ok();
    if (!apiRef) return ok();

    // Which lease was this for? Our own payment request first, otherwise a unit pay code used as the reference
    let leaseId: string | null = null;
    const { data: pr } = await svc.from("payment_requests").select("id, lease_id").eq("owner_id", owner).eq("ref", apiRef).maybeSingle();
    if (pr) leaseId = pr.lease_id;
    else {
      const { data: units } = await svc.from("units").select("id").eq("owner_id", owner).ilike("pay_code", apiRef.replace(/[%_\\]/g, "\\$&"));
      if (units && units.length === 1) {
        const { data: ls } = await svc.from("leases").select("id").eq("owner_id", owner).eq("unit_id", units[0].id).eq("status", "active")
          .order("created_at", { ascending: false }).limit(1);
        leaseId = ls?.[0]?.id ?? null;
      }
    }
    if (!leaseId) return ok(); // left for manual assigning

    const { data: lease } = await svc.from("leases").select("*").eq("id", leaseId).single();
    if (!lease) return ok();
    const [{ data: pays }, { data: bills }, { data: wo }] = await Promise.all([
      svc.from("payments").select("type, amount").eq("lease_id", leaseId),
      svc.from("charges").select("type, amount").eq("lease_id", leaseId),
      svc.from("write_offs").select("amount").eq("lease_id", leaseId),
    ]);
    const parts = allocate(amount, balances(lease, pays ?? [], bills ?? [], wo ?? []));
    const { error: payErr } = await svc.from("payments").insert(
      parts.map((p) => ({ owner_id: owner, lease_id: leaseId, type: p.type, amount: p.amount, paid_on: paidOn, method: "M-Pesa", reference: invoice })),
    );
    if (payErr) { console.error("Could not record payment", invoice, payErr.message); return ok(); }

    await svc.from("mpesa_payments").update({ status: "matched", lease_id: leaseId }).eq("trans_id", invoice);
    if (pr) await svc.from("payment_requests").update({ status: "paid" }).eq("id", pr.id);
    return ok();
  } catch (e) {
    console.error("pay-hook error", e);
    return ok();
  }
});