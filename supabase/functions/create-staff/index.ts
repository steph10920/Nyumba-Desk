// Lets an admin create, or reset the password of, a staff account that signs in with a phone number.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
const reply = (body: unknown) => new Response(JSON.stringify(body), { headers: { ...cors, "Content-Type": "application/json" } });
const env = (k: string) => Deno.env.get(k)!;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const caller = createClient(env("SUPABASE_URL"), env("SUPABASE_ANON_KEY"), { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } });
    const service = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"));
    const { data: { user } } = await caller.auth.getUser();
    const me = user && (await service.from("profiles").select("role, active, owner_id").eq("id", user.id).single()).data;
    if (!me?.active || me.role !== "admin") return reply({ error: "Only an admin can do this." });

    const { email, password, full_name, role, reset } = await req.json();
    if (!/^\d{11,13}@phone\.invalid$/.test(email ?? "")) return reply({ error: "Enter a valid phone number." });
    if (String(password ?? "").length < 8) return reply({ error: "The password needs at least 8 characters." });

    if (reset) {
      // Only someone in this admin's own team
      const { data: person } = await service.from("profiles").select("id").eq("email", email).eq("owner_id", me.owner_id).maybeSingle();
      if (!person) return reply({ error: "That person is not in your team." });
      const { error } = await service.auth.admin.updateUserById(person.id, { password });
      return reply(error ? { error: error.message } : { ok: true });
    }

    if (!["manager", "accountant", "caretaker"].includes(role) || !String(full_name ?? "").trim()) return reply({ error: "Enter a name and access level." });
    // The same invitation email staff use, so the new account joins this workspace
    const invite = await caller.from("invites").insert({ email, full_name: full_name.trim(), role });
    if (invite.error) return reply({ error: invite.error.code === "23505" ? "That number has already been added." : invite.error.message });
    const made = await service.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: full_name.trim() } });
    const joined = made.data.user && (await service.from("profiles").select("owner_id").eq("id", made.data.user.id).maybeSingle()).data;
    if (made.error || joined?.owner_id !== me.owner_id) {
      // Leave nothing half made
      if (made.data.user) await service.auth.admin.deleteUser(made.data.user.id);
      await caller.from("invites").delete().eq("email", email);
      return reply({ error: made.error?.message ?? "The account could not join your team." });
    }
    return reply({ ok: true });
  } catch (e) {
    return reply({ error: String(e) });
  }
});
