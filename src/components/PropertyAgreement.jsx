import { useEffect, useState } from "react";
import { supabase } from "../supabase";
import { ask } from "../popups";
import { usePerms } from "../permissions";
import { Agreement, buildBody } from "./Agreement";
import { find, occupancy, unitName } from "../utils";

// The property's main agreement: upload or edit it here, then send it to each tenant
export default function PropertyAgreement({ d, propertyId }) {
  const { role } = usePerms();
  const [text, setText] = useState("");
  const [saved, setSaved] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [lease, setLease] = useState(null);
  const allowed = role === "admin" || role === "manager";

  useEffect(() => {
    if (!allowed) return;
    (async () => {
      const own = await supabase.from("property_agreements").select("text").eq("property_id", propertyId).maybeSingle();
      if (own.error) return setMsg(own.error.message);
      if (own.data) { setText(own.data.text); return setSaved(own.data.text); }
      const main = await supabase.from("agreement_templates").select("body").maybeSingle();
      setText(main.data?.body || "");
    })();
  }, [propertyId, allowed]);
  if (!allowed) return null;

  const tenants = d.units.filter((u) => u.property_id === propertyId)
    .map((u) => ({ unit: u, lease: occupancy(d, u.id)?.lease })).filter((x) => x.lease);

  const upload = async (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    setMsg("Reading the file…");
    try {
      let content;
      if (/\.docx$/i.test(file.name)) {
        const { default: mammoth } = await import("mammoth");
        content = (await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() })).value;
      } else if (/\.txt$/i.test(file.name)) content = await file.text();
      else return setMsg("Choose a Word (.docx) or text (.txt) file. A PDF cannot be edited, so it cannot be used here.");
      setText(content.replace(/\n{3,}/g, "\n\n").trim());
      setMsg("Check the text below, then save.");
    } catch {
      setMsg("That file could not be read.");
    }
  };

  const save = async () => {
    setBusy(true); setMsg("");
    const { error } = await supabase.from("property_agreements").upsert({ property_id: propertyId, text, updated_at: new Date().toISOString() });
    if (error) { setBusy(false); return setMsg(error.message); }
    setSaved(text);
    let note = "Saved.";
    if (tenants.length && (await ask("Also update this property's unsigned tenant agreements? Signed ones stay as they are, and links already sent are cancelled.", { title: "Update tenants", ok: "Update" }))) {
      let count = 0;
      for (const { lease: l } of tenants) {
        const built = await buildBody(d, l);
        if (!built.body) { note = built.error; break; }
        const r = await supabase.from("agreements").update({ body: built.body, sign_token: null, sign_expires: null })
          .eq("lease_id", l.id).is("signed_at", null).select("lease_id");
        if (r.error) { note = r.error.message; break; }
        count += r.data.length;
        note = `Saved. ${count} tenant agreement${count === 1 ? "" : "s"} updated.`;
      }
    }
    setMsg(note); setBusy(false);
  };

  return (
    <details className="guide prop-agree">
      <summary>Main tenancy agreement {saved ? "" : "(not saved yet)"}</summary>
      <label className="btn small">Upload Word or text file<input type="file" accept=".docx,.txt" hidden onChange={upload} /></label>
      <label>Terms (start a heading with #)<textarea rows={14} value={text} onChange={(e) => setText(e.target.value)} /></label>
      <p className="sub">These fill in for each tenant: {"{house_no} {location} {start_date} {rent} {deposit} {garbage_fee} {water_rate}"}</p>
      <button type="button" className="btn" disabled={busy || text.trim().length < 20 || text === saved} onClick={save}>{busy ? "Saving…" : "Save agreement"}</button>
      {msg && <p role="status">{msg}</p>}
      {saved && tenants.length > 0 && (
        <>
          <h4>Send to tenants</h4>
          {tenants.map(({ unit, lease: l }) => (
            <p className="row" key={l.id}>
              <span>{unitName(d, unit)} · {find(d, "tenants", l.tenant_id)?.name}</span>
              <button type="button" className="link" onClick={() => setLease(l)}>Open and send</button>
            </p>
          ))}
        </>
      )}
      {lease && <Agreement d={d} lease={lease} onClose={() => setLease(null)} />}
    </details>
  );
}
