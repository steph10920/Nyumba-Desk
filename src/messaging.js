import { supabase } from "./supabase";

async function call(fn, body) {
  const { data, error } = await supabase.functions.invoke(fn, { body });
  if (error) {
    if (error.name === "FunctionsFetchError") {
      return { ok: false, error: `Could not reach the ${fn} function. Check it is deployed in Supabase with exactly that name, then look at its Logs.` };
    }
    let detail = error.message;
    try {
      const b = await error.context.json();
      detail = b.error || b.message || detail;
    } catch { /* keep the generic message */ }
    return { ok: false, error: detail };
  }
  return data?.error ? { ok: false, error: data.error } : { ok: true, ...data };
}

// kind: "tenant" sends the welcome message, "lease" the tenancy details, "test" a test
export const sendWhatsApp = (kind, id, phone) => call("send-whatsapp", { kind, id, phone });
export const checkWhatsApp = () => call("send-whatsapp", { kind: "check" });
export const sendEmail = (kind, id, email) => call("send-email", { kind, id, email });
export const checkEmail = () => call("send-email", { kind: "check" });

// Sends a tenant their message by the workspace's chosen channel: "email", "whatsapp", "both" or "none"
export async function notifyTenant(channel, kind, id, tenant) {
  if (channel === "none") return { ok: true, text: "Saved. Automatic messages are switched off in Settings." };
  const parts = [];
  if (channel === "email" || channel === "both") {
    if (!tenant?.email) parts.push({ ok: false, text: "Email not sent: this tenant has no email address." });
    else {
      const r = await sendEmail(kind, id);
      parts.push(r.ok ? { ok: true, text: `Email sent to ${tenant.email}.` } : { ok: false, text: `Email failed: ${r.error}` });
    }
  }
  if (channel === "whatsapp" || channel === "both") {
    if (!tenant?.phone) parts.push({ ok: false, text: "WhatsApp not sent: this tenant has no phone number." });
    else {
      const r = await sendWhatsApp(kind, id);
      parts.push(r.ok ? { ok: true, text: `WhatsApp message sent to ${tenant.phone}.` } : { ok: false, text: `WhatsApp failed: ${r.error}` });
    }
  }
  return { ok: parts.every((p) => p.ok), text: parts.map((p) => p.text).join(" ") };
}

// Sends an M-Pesa payment prompt to the tenant's phone (through the workspace's IntaSend account)
export const requestPayment = (lease_id, amount) => call("pay-request", { lease_id, amount });