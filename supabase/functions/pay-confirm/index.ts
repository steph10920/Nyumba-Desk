// Daraja C2B: records Paybill payments, and with &t=validate rejects a wrong house code. Deploy with --no-verify-jwt.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const reply = (ResultCode: number | string, ResultDesc: string, status = 200) =>
  new Response(JSON.stringify({ ResultCode, ResultDesc }), { status, headers: { "Content-Type": "application/json" } });
const db = () => createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

// The secret k in the address says which landlord this is
async function landlord(svc: any, req: Request): Promise<string | null> {
  const key = new URL(req.url).searchParams.get("k") ?? "";
  if (key.length < 20) return null;
  const { data } = await svc.from("workspace_secrets").select("owner_id").eq("mpesa_key", key).maybeSingle();
  return data?.owner_id ?? null;
}

// The account number typed by the tenant is the house pay code
async function activeLease(svc: any, owner: string, ref: string): Promise<any | null> {
  if (!ref) return null;
  const { data: units } = await svc.from("units").select("id").eq("owner_id", owner).ilike("pay_code", ref.replace(/[%_\\]/g, "\\$&"));
  if (units?.length !== 1) return null;
  const { data: leases } = await svc.from("leases").select("*").eq("owner_id", owner).eq("unit_id", units[0].id).eq("status", "active");
  return leases?.length === 1 ? leases[0] : null;
}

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
  if (req.method !== "POST") return reply(0, "Accepted");
  const validating = new URL(req.url).searchParams.get("t") === "validate";
  try {
    const svc = db();
    const owner = await landlord(svc, req);
    if (!owner) return reply(1, "Forbidden", 403);
    const b = await req.json();
    if (validating) {
      const found = await activeLease(svc, owner, String(b.BillRefNumber ?? "").trim());
      return found ? reply(0, "Accepted") : reply("C2B00012", "Rejected"); // invalid account number
    }
    const trans = String(b.TransID ?? "").trim();
    const amount = Number(b.TransAmount);
    const ref = String(b.BillRefNumber ?? "").trim();
    if (!trans || !(amount > 0)) return reply(0, "Accepted");

    // Ignore notifications meant for a different Paybill
    const { data: cfg } = await svc.from("workspace_settings").select("paybill_number").eq("owner_id", owner).maybeSingle();
    if (cfg?.paybill_number && String(b.BusinessShortCode) !== String(cfg.paybill_number).trim()) return reply(0, "Accepted");

    // TransTime looks like 20261227143005, in Kenya time
    const t = String(b.TransTime ?? "");
    const paidAt = /^\d{14}$/.test(t)
      ? new Date(`${t.slice(0, 4)}-${t.slice(4, 6)}-${t.slice(6, 8)}T${t.slice(8, 10)}:${t.slice(10, 12)}:${t.slice(12)}+03:00`)
      : new Date();
    const paidOn = paidAt.toLocaleDateString("en-CA", { timeZone: "Africa/Nairobi" });

    // Save the notification first. The same TransID is only ever recorded once.
    const { error: insErr } = await svc.from("mpesa_payments").insert({
      owner_id: owner, trans_id: trans, amount, account_ref: ref || null, msisdn: b.MSISDN ? String(b.MSISDN) : null,
      paid_on: paidOn, paid_at: paidAt.toISOString(), status: "unmatched",
    });
    if (insErr) {
      if (insErr.code === "23505") return reply(0, "Accepted");
      console.error("Could not save", trans, insErr.message);
      return reply(1, "Not saved", 500);
    }

    const lease = await activeLease(svc, owner, ref);
    if (!lease) return reply(0, "Accepted"); // stays unmatched for the landlord to assign

    const [pays, bills, offs] = await Promise.all(["payments", "charges", "write_offs"].map((table) => svc.from(table).select("*").eq("lease_id", lease.id)));
    if (pays.error || bills.error || offs.error) return reply(0, "Accepted");
    const parts = allocate(amount, balances(lease, pays.data, bills.data, offs.data));
    const { error: payErr } = await svc.from("payments").insert(
      parts.map((p) => ({ owner_id: owner, lease_id: lease.id, type: p.type, amount: p.amount, paid_on: paidOn, method: "M-Pesa", reference: trans })),
    );
    if (payErr) console.error("Could not record payment", trans, payErr.message);
    else await svc.from("mpesa_payments").update({ status: "matched", lease_id: lease.id }).eq("owner_id", owner).eq("trans_id", trans);
    return reply(0, "Accepted");
  } catch (e) {
    console.error(e);
    // Never block a tenant's money because of our own fault
    return validating ? reply(0, "Accepted") : reply(1, "Error", 500);
  }
});
