import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { supabase } from "../supabase";
import { find, money, unitName } from "../utils";

export function Agreement({ d, lease, onClose }) {
  const tenant = find(d, "tenants", lease.tenant_id);
  const unit = find(d, "units", lease.unit_id);
  const [y, m, day] = (lease.start_date || "").split("-");
  const [copy, setCopy] = useState(null);
  const [problem, setProblem] = useState("");

  // Use the saved copy if there is one, otherwise fill the landlord's template and save it
  useEffect(() => {
    (async () => {
      const saved = await supabase.from("agreements").select("body").eq("lease_id", lease.id).maybeSingle();
      if (saved.error) return setProblem(saved.error.message);
      if (saved.data) return setCopy(saved.data.body);
      const own = await supabase.from("agreement_templates").select("*").maybeSingle();
      if (own.error) return setProblem(own.error.message);
      if (!own.data) return setProblem("Set up your agreement under Settings first.");
      const values = {
        location: own.data.location, house_no: unit ? unitName(d, unit) : "______",
        start_date: y ? `${day}/${m}/${y}` : "______", rent: lease.rent ? money(lease.rent) : "______",
        deposit: lease.deposit ? money(lease.deposit) : "______",
        garbage_fee: lease.garbage_fee || "______", water_rate: lease.water_rate || "______",
      };
      const body = {
        landlord: own.data.landlord_name, idNo: own.data.id_no, phone: own.data.phone,
        tenant: tenant?.name || "", tenantPhone: tenant?.phone || "",
        text: own.data.body.replace(/\{(\w+)\}/g, (all, k) => values[k] ?? all),
      };
      const { error } = await supabase.from("agreements").insert({ lease_id: lease.id, body });
      if (error) return setProblem(error.message);
      setCopy(body);
    })();
  }, [lease.id]);

  return createPortal(
    <div className="agreement" role="dialog" aria-label="Tenancy agreement">
      <div className="agreement-actions">
        <button className="btn" disabled={!copy} onClick={() => window.print()}>Print agreement</button>
        <button className="link" onClick={onClose}>Close</button>
      </div>
      {!copy && <p role="status">{problem || "Preparing agreement…"}</p>}
      {copy && (
        <>
          <h2>TENANCY AGREEMENT</h2>
          <p>This Tenancy Agreement is made on this ___ day of ______ 20___</p>
          <p><b>BETWEEN:</b><br />Landlord Name: {copy.landlord}<br />ID/Passport No: {copy.idNo}<br />Phone: {copy.phone}</p>
          <p><b>AND:</b><br />Tenant Name: {copy.tenant}<br />ID/Passport No: ________________<br />Phone: {copy.tenantPhone}</p>
          {copy.text.split("\n").map((l, i) => (l.startsWith("# ") ? <h3 key={i}>{l.slice(2)}</h3> : <p key={i}>{l}</p>))}
          {["Landlord", "Tenant", "Witness"].map((who) => <p key={who} className="sign">{who} name: ______________________ Signature: ________________ Date: __________</p>)}
        </>
      )}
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
