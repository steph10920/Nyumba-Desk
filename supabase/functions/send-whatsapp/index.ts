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

    const api = `https://graph.facebook.com/${env("WA_API_VERSION")}/${env("WA_PHONE_ID")}`;
    const headers = { Authorization: `Bearer ${env("WA_TOKEN")}`, "Content-Type": "application/json" };
    if (kind === "check") {
      const r = await (await fetch(api, { headers })).json();
      return reply(r.error ? { error: r.error.message } : { number: r.display_phone_number, name: r.verified_name, own: true });
    }

    let to = String((kind === "test" ? phone : tenant?.phone) ?? "").replace(/\D/g, "");
    if (to.startsWith("0")) to = "254" + to.slice(1);
    if (to.length < 11) return reply({ error: "No valid phone number." });

    // Template placeholders, in order: welcome = name, company. Tenancy = name, rent, start date.
    const values = kind === "lease" ? [tenant.name, lease.rent, lease.start_date] : kind === "tenant" ? [tenant.name, env("COMPANY_NAME")] : [];
    const template = kind === "test"
      ? { name: "hello_world", language: { code: "en_US" } }
      : { name: kind === "lease" ? "tenancy_details" : "tenant_welcome", language: { code: "en" }, components: [{ type: "body", parameters: values.map((v) => ({ type: "text", text: String(v) })) }] };
    const r = await (await fetch(`${api}/messages`, { method: "POST", headers, body: JSON.stringify({ messaging_product: "whatsapp", to, type: "template", template }) })).json();
    return reply(r.error ? { error: r.error.message } : { sent: true });
  } catch (e) {
    return reply({ error: String(e) });
  }
});
