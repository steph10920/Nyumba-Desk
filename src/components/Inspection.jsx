import { useCallback, useEffect, useState } from "react";
import { supabase } from "../supabase";
import { Modal } from "./ui";
import { sendWhatsApp } from "../whatsapp";
import { CONDITIONS, ITEMS, complete, dropped } from "../inspection";
import { find, unitName } from "../utils";

export default function Inspection({ d, lease, onClose }) {
  const [reports, setReports] = useState(null);
  const [kind, setKind] = useState("in");
  const [items, setItems] = useState({});
  const [msg, setMsg] = useState("");
  const tenant = find(d, "tenants", lease.tenant_id);

  const load = useCallback(async () => {
    const { data, error } = await supabase.from("inspections").select("*").eq("lease_id", lease.id);
    if (error) return setMsg(error.message);
    setReports(Object.fromEntries(data.map((r) => [r.kind, r])));
  }, [lease.id]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { setItems(reports?.[kind]?.items || {}); }, [reports, kind]);

  const report = reports?.[kind], before = reports?.in?.items;
  const signed = !!report?.signed_at;
  const set = (item, patch) => setItems((all) => ({ ...all, [item]: { ...all[item], ...patch } }));

  const save = async () => {
    if (!complete(items)) return setMsg("Choose a condition for every item.");
    // Changing a report cancels any link already sent
    const { error } = await supabase.from("inspections").upsert({ lease_id: lease.id, kind, items, sign_token: null, sign_expires: null });
    setMsg(error ? error.message : "Saved.");
    if (!error) load();
  };
  const send = async () => {
    const site = import.meta.env.VITE_SITE_URL || (window.Capacitor?.isNativePlatform() ? "" : window.location.origin);
    if (!site) return setMsg("Add VITE_SITE_URL to your .env file to send links from the app.");
    const token = crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "");
    const sign_expires = new Date(Date.now() + 14 * 86400000).toISOString();
    const { error } = await supabase.from("inspections").update({ sign_token: token, sign_expires }).eq("lease_id", lease.id).eq("kind", kind);
    if (error) return setMsg(error.message);
    sendWhatsApp(tenant?.phone, [`Please check and sign the ${kind === "in" ? "move-in" : "move-out"} condition report for your house:`, `${site.replace(/\/$/, "")}/?check=${token}`]);
  };

  return (
    <Modal title={`Inspection: ${tenant?.name}`} onClose={onClose}>
      <p>{unitName(d, find(d, "units", lease.unit_id))}</p>
      <div className="seg">
        {[["in", "Move-in"], ["out", "Move-out"]].map(([k, label]) => <button type="button" key={k} aria-pressed={kind === k} onClick={() => { setKind(k); setMsg(""); }}>{label}</button>)}
      </div>
      {reports && ITEMS.map((item) => {
        const worse = kind === "out" && items[item]?.c && dropped(before?.[item]?.c, items[item].c);
        return (
          <div className={`check${worse ? " worse" : ""}`} key={item}>
            <span>{item}{kind === "out" && <small>At move-in: {before?.[item]?.c || "not recorded"}{worse && " · dropped"}</small>}</span>
            {CONDITIONS.map((c) => <button type="button" key={c} disabled={signed} aria-pressed={items[item]?.c === c} onClick={() => set(item, { c })}>{c}</button>)}
            <input placeholder="Note (optional)" disabled={signed} value={items[item]?.note || ""} onChange={(e) => set(item, { note: e.target.value })} />
          </div>
        );
      })}
      {report && <p>Recorded on {report.done_on}. {signed ? `Signed by ${report.signed_name}.` : "Not signed by the tenant."}</p>}
      {reports && !signed && <button type="button" className="btn" onClick={save}>Save report</button>}
      {report && !signed && <button type="button" className="btn" onClick={send}>Send to tenant to sign</button>}
      {msg && <p role="status">{msg}</p>}
    </Modal>
  );
}
