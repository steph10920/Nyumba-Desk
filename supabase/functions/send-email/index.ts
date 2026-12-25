import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
const reply = (body: unknown) => new Response(JSON.stringify(body), { headers: { ...cors, "Content-Type": "application/json" } });
const env = (k: string) => Deno.env.get(k) ?? "";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    // Runs as the signed-in user, so database access rules still apply
    const db = createClient(env("SUPABASE_URL"), env("SUPABASE_ANON_KEY"), { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } });
    const { data: { user } } = await db.auth.getUser();
    // Only the accounts you list may send with your credentials
    if (!user || !env("SENDER_USER_IDS").split(",").map((s) => s.trim()).includes(user.id)) return reply({ error: "This account is not allowed to send messages." });
    const { kind, id, phone, email } = await req.json();

    let lease: any = null, tenant: any = null;
    if (kind === "lease") {
      lease = (await db.from("leases").select("*").eq("id", id).single()).data;
      tenant = lease && (await db.from("tenants").select("*").eq("id", lease.tenant_id).single()).data;
    } else if (kind === "tenant") tenant = (await db.from("tenants").select("*").eq("id", id).single()).data;

    const from = env("EMAIL_FROM"), company = env("COMPANY_NAME");
    if (kind === "check") return reply(from && env("RESEND_API_KEY") ? { from } : { error: "Email secrets are not set." });
    const to = kind === "test" ? email : tenant?.email;
    if (!to) return reply({ error: "No email address." });
    const text = kind === "lease"
      ? `Hello ${tenant.name},\n\nYour tenancy starts on ${lease.start_date}. Monthly rent is KES ${lease.rent}.\n\n${company}`
      : `Hello ${tenant?.name ?? ""},\n\nWelcome to ${company}.`;
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${env("RESEND_API_KEY")}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to, subject: kind === "lease" ? "Your tenancy details" : `Welcome to ${company}`, text }),
    });
    return reply(r.ok ? { sent: true } : { error: (await r.json()).message });
  } catch (e) {
    return reply({ error: String(e) });
  }
});
