import AutomationSettings from "../components/AutomationSettings";
import AgreementSettings from "../components/AgreementSettings";
import { useEffect, useState } from "react";
import { supabase } from "../supabase";
import { checkWhatsApp, sendWhatsApp } from "../messaging";

export default function Settings({ d, reload, me }) {
  const cur = d.workspace_settings[0] || {};
  const [f, setF] = useState({
    company_name: cur.company_name || "", contact_phone: cur.contact_phone || "", payment_instructions: cur.payment_instructions || "",
    wa_phone_number_id: cur.wa_phone_number_id || "", wa_template_welcome: cur.wa_template_welcome || "tenant_welcome",
    wa_template_tenancy: cur.wa_template_tenancy || "tenancy_details", wa_lang: cur.wa_lang || "en",
  });
  const [token, setToken] = useState("");
  const [hasToken, setHasToken] = useState(false);
  const [msg, setMsg] = useState(null);
  const [conn, setConn] = useState(null);
  const [testPhone, setTestPhone] = useState("");
  const [testMsg, setTestMsg] = useState(null);

  const check = async () => {
    setConn({ ok: true, text: "Checking with WhatsApp…" });
    const r = await checkWhatsApp();
    setConn(r.ok
      ? { ok: true, text: `Messages are sent from ${r.number}${r.name ? ` (${r.name})` : ""}, ${r.own ? "your own WhatsApp number" : "the shared system number"}.` }
      : { ok: false, text: r.error });
  };
  useEffect(() => { supabase.rpc("has_wa_token").then(({ data }) => setHasToken(!!data)); check(); }, []);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const save = async (e) => {
    e.preventDefault();
    setMsg(null);
    const id = f.wa_phone_number_id.trim();
    const tk = token.trim();
    if (id && !/^\d{10,20}$/.test(id)) return setMsg({ ok: false, text: "The phone number ID should be digits only, about 15 of them. It is not your phone number: Meta gives it to you on the API setup page." });
    if (tk && (!tk.startsWith("EAA") || tk.length < 100 || /\s/.test(tk))) return setMsg({ ok: false, text: "That doesn't look like a Meta access token. It starts with EAA, is very long, and has no spaces. Use the copy button on Meta's page." });

    const clean = Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.trim()]));
    const { error } = await supabase.from("workspace_settings").upsert({ owner_id: me.owner_id, ...clean });
    if (error) return setMsg({ ok: false, text: error.message });
    if (tk) {
      const { error: e2 } = await supabase.rpc("set_wa_token", { token: tk });
      if (e2) return setMsg({ ok: false, text: e2.message });
      setToken("");
      setHasToken(true);
    }
    setMsg({ ok: true, text: "Settings saved." });
    reload();
    check();
  };

  const test = async () => {
    setTestMsg({ ok: true, text: "Sending…" });
    const r = await sendWhatsApp("test", null, testPhone);
    setTestMsg(r.ok ? { ok: true, text: "Test message sent. Check that phone." } : { ok: false, text: `Could not send: ${r.error}` });
  };

  return (
    <>
      <h2>Settings</h2>
      <p className="sub">Tenants receive their account messages on WhatsApp automatically. You only need your company details. No Meta or WhatsApp account is needed.</p>

      <form className="add settings" onSubmit={save}>
        <h3>Company details</h3>
        <label>Company name (shown in every message)<input value={f.company_name} onChange={set("company_name")} placeholder="Your company or agency name" /></label>
        <label>Contact phone for tenants<input value={f.contact_phone} onChange={set("contact_phone")} placeholder="0712 345 678" /></label>
        <label>Payment instructions
          <input value={f.payment_instructions} onChange={set("payment_instructions")} placeholder="Pay via M-Pesa Paybill 123456, account: your unit number" />
        </label>

        <details className="guide" open={!!cur.wa_phone_number_id}>
          <summary>Advanced: send from my own WhatsApp Business number</summary>
          <p className="sub">Optional. By default messages go out from the shared system number. To use your own number instead, connect it through Meta and add the two values here.</p>
          <ol>
            <li>Go to developers.facebook.com, create an app, and choose "Connect with customers through WhatsApp".</li>
            <li>Under WhatsApp, API setup, copy the <b>Phone number ID</b> and generate an <b>access token</b>.</li>
            <li>Paste them below and save. This page then shows the number they belong to.</li>
            <li>Create your two message templates in WhatsApp Manager and wait for approval.</li>
          </ol>
          <label>WhatsApp phone number ID<input value={f.wa_phone_number_id} onChange={set("wa_phone_number_id")} placeholder="About 15 digits, from Meta's API setup page" /></label>
          <label>Access token
            <input type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)}
              placeholder={hasToken ? "Saved. Leave blank to keep it" : "Paste the token from Meta"} />
          </label>
          <label>Welcome template name<input value={f.wa_template_welcome} onChange={set("wa_template_welcome")} /></label>
          <label>Tenancy details template name<input value={f.wa_template_tenancy} onChange={set("wa_template_tenancy")} /></label>
          <label>Template language code<input value={f.wa_lang} onChange={set("wa_lang")} /></label>
        </details>

        <button className="btn">Save settings</button>
        {msg && <p className={msg.ok ? "ok" : "err"}>{msg.text}</p>}
      </form>

      <div className="titlerow gap"><h2>WhatsApp sending</h2><button className="link act" onClick={check}>Check again</button></div>
      {conn && <p className={conn.ok ? "ok" : "err"}>{conn.text}</p>}

      <h2 className="gap">Send a test message</h2>
      <div className="add">
        <label>Phone number<input value={testPhone} onChange={(e) => setTestPhone(e.target.value)} placeholder="0712 345 678" /></label>
        <button className="btn" type="button" onClick={test} disabled={!testPhone.trim()}>Send test</button>
      </div>
      {testMsg && <p className={testMsg.ok ? "ok" : "err"}>{testMsg.text}</p>}
      {me.role === "admin" && <AgreementSettings me={me} />}
      {me.role === "admin" && <AutomationSettings me={me} />}
    </>
  );
}