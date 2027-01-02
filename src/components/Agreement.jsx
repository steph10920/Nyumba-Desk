import AgreementText from "./AgreementText";
import SignaturePad from "./SignaturePad";
import { usePerms } from "../permissions";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { supabase } from "../supabase";
import { find, money, unitName } from "../utils";

// Fills the agreement for one tenant
export async function buildBody(d, lease) {
      const tenant = find(d, "tenants", lease.tenant_id);
      const unit = find(d, "units", lease.unit_id);
      const [y, m, day] = (lease.start_date || "").split("-");
      const own = await supabase.from("agreement_templates").select("*").maybeSingle();
      if (own.error) return ({ error: own.error.message });
      if (!own.data) return ({ error: "Add the landlord details under Settings first." });
      const main = await supabase.from("property_agreements").select("text").eq("property_id", unit?.property_id).maybeSingle();
      const values = {
        location: own.data.location, house_no: unit ? unitName(d, unit) : "______",
        start_date: y ? `${day}/${m}/${y}` : "______", rent: lease.rent ? money(lease.rent) : "______",
        deposit: lease.deposit ? money(lease.deposit) : "______",
        garbage_fee: lease.garbage_fee || "______", water_rate: Number(lease.water_rate) || Number(find(d, "properties", unit?.property_id)?.water_rate) || "______",
      };
      const body = {
        landlord: own.data.landlord_name, idNo: own.data.id_no, phone: own.data.phone,
        tenant: tenant?.name || "", tenantPhone: tenant?.phone || "",
        text: (main.data?.text || own.data.body).replace(/\{(\w+)\}/g, (all, k) => values[k] ?? all),
      };
      return { body };
}

export function Agreement({ d, lease, onClose }) {
  const tenant = find(d, "tenants", lease.tenant_id);
  const unit = find(d, "units", lease.unit_id);
  const [y, m, day] = (lease.start_date || "").split("-");
  const [copy, setCopy] = useState(null);
  const [problem, setProblem] = useState("");
  const [signed, setSigned] = useState(null);
  const [note, setNote] = useState("");
  const { role } = usePerms();
  const [signing, setSigning] = useState(false);
  const [name, setName] = useState("");
  const [signature, setSignature] = useState("");
  const [version, setVersion] = useState(0);
  const landlordSign = async (e) => {
    e.preventDefault();
    const { error } = await supabase.rpc("landlord_sign", { p_lease: lease.id, p_name: name, p_signature: signature });
    if (error) return setNote(error.message);
    setNote(""); setSigning(false); setVersion(version + 1);
  };
  useEffect(() => {
    if (copy) supabase.from("agreements").select("*").eq("lease_id", lease.id).maybeSingle().then(({ data }) => setSigned(data));
  }, [copy, lease.id, version]);

  const send = async () => {
    // The link must open the website, which the app's own address is not
    const site = import.meta.env.VITE_SITE_URL || (window.Capacitor?.isNativePlatform() ? "" : window.location.origin);
    if (!site) return setNote("Add VITE_SITE_URL to your .env file to send links from the app.");
    const { data, error } = await supabase.rpc("request_signature", { p_lease: lease.id });
    if (error) return setNote(error.message);
    const link = `${site.replace(/\/$/, "")}/?sign=${data}`;
    let phone = String(tenant?.phone || "").replace(/\D/g, "");
    if (phone.startsWith("0")) phone = "254" + phone.slice(1);
    setNote(`Link (valid 14 days): ${link}`);
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(`Please read and sign your tenancy agreement: ${link}`)}`, "_blank");
  };

  // Use the saved copy if there is one, otherwise fill the landlord's template and save it
  useEffect(() => {
    (async () => {
      const saved = await supabase.from("agreements").select("body").eq("lease_id", lease.id).maybeSingle();
      if (saved.error) return setProblem(saved.error.message);
      if (saved.data) return setCopy(saved.data.body);
      const { body, error: missing } = await buildBody(d, lease);
      if (!body) return setProblem(missing);
      const { error } = await supabase.from("agreements").insert({ lease_id: lease.id, body });
      if (error) return setProblem(error.message);
      setCopy(body);
    })();
  }, [lease.id]);

  return createPortal(
    <div className="agreement" role="dialog" aria-label="Tenancy agreement">
      <div className="agreement-actions">
        <button className="btn" disabled={!copy} onClick={() => window.print()}>Print agreement</button>
        {copy && !signed?.signed_at && <button className="btn" onClick={send}>Send for signing</button>}
        {signed && !signed.landlord_signature && (role === "admin" || role === "manager") && <button className="btn" onClick={() => { setName(copy.landlord || ""); setSigning(true); }}>Sign as landlord</button>}
        <button className="link" onClick={onClose}>Close</button>
      </div>
      {!copy && <p role="status">{problem || "Preparing agreement…"}</p>}
      {note && <p className="signnote" role="status">{note}</p>}
      {signing && (
        <form className="landlord-sign" onSubmit={landlordSign}>
          <label>Landlord's full name<input required value={name} onChange={(e) => setName(e.target.value)} /></label>
          <SignaturePad onChange={setSignature} />
          <button className="btn" disabled={!signature}>Save signature</button>
        </form>
      )}
      {copy && <AgreementText copy={copy} signed={signed} />}
    </div>,
    document.body,
  );
}

// Opens the agreement as soon as a new lease (tenant given a house) is saved
export default function NewAgreement({ d }) {
  const [known] = useState(() => new Set(d.leases.map((l) => l.id)));
  const [lease, setLease] = useState(null);
  useEffect(() => {
    const added = d.leases.find((l) => !known.has(l.id));
    d.leases.forEach((l) => known.add(l.id));
    if (added) setLease(added);
  }, [d.leases, known]);
  return lease && <Agreement d={d} lease={lease} onClose={() => setLease(null)} />;
}
