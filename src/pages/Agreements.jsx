import { useCallback, useEffect, useState } from "react";
import { supabase } from "../supabase";
import { Agreement } from "../components/Agreement";
import DataTable from "../components/DataTable";
import { Modal } from "../components/ui";
import { find, leaseName } from "../utils";

const FIELDS = [["landlord", "Landlord name"], ["idNo", "Landlord ID number"], ["phone", "Landlord phone"], ["tenant", "Tenant name"], ["tenantPhone", "Tenant phone"]];

// Every tenant's agreement: its status, a view of it, and editing until it is signed
export default function Agreements({ d }) {
  const [copies, setCopies] = useState([]);
  const [viewing, setViewing] = useState(null);
  const [editing, setEditing] = useState(null);
  const [body, setBody] = useState({});
  const [err, setErr] = useState("");

  const load = useCallback(async () => {
    const { data, error } = await supabase.from("agreements").select("lease_id, body, signed_at, sign_expires");
    if (error) setErr(error.message); else { setCopies(data); setErr(""); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const rows = d.leases.map((lease) => {
    const copy = copies.find((c) => c.lease_id === lease.id);
    const status = !copy ? "Not prepared" : copy.signed_at ? "Signed" : copy.sign_expires && new Date(copy.sign_expires) > new Date() ? "Awaiting signature" : "Not sent";
    return { id: lease.id, lease, copy, status, name: leaseName(d, lease), tenant: find(d, "tenants", lease.tenant_id)?.name };
  }).filter((r) => r.copy || r.lease.status === "active");

  const edit = (r) => { setBody(r.copy.body); setEditing(r); setErr(""); };
  const save = async (e) => {
    e.preventDefault();
    // A changed agreement needs a new link, so nobody signs wording they have not seen
    const { data, error } = await supabase.from("agreements").update({ body, sign_token: null, sign_expires: null }).eq("lease_id", editing.id).select("lease_id");
    if (error || !data.length) return setErr(error?.message || "You cannot edit this agreement.");
    setEditing(null);
    load();
  };

  return (
    <>
      <div className="pagehead"><div><h2>Agreements</h2><p>{rows.filter((r) => r.status === "Signed").length} signed of {rows.length}</p></div></div>
      {err && !editing && <p className="err">{err}</p>}
      <DataTable rows={rows} empty="Assign a tenant to a house first." search={(r) => `${r.name} ${r.tenant} ${r.status}`}
        cols={[["Tenant", (r) => r.name], ["Status", (r) => r.status]]}
        actions={(r) => (
          <>
            <button type="button" className="link act" onClick={() => setViewing(r.lease)}>{r.copy ? "View" : "Prepare"}</button>
            {r.copy && !r.copy.signed_at && <button type="button" className="link" onClick={() => edit(r)}>Edit</button>}
          </>
        )} />
      {viewing && <Agreement d={d} lease={viewing} onClose={() => { setViewing(null); load(); }} />}
      {editing && (
        <Modal title="Edit agreement" onClose={() => setEditing(null)}>
          <form onSubmit={save} className="agree-edit">
            {FIELDS.map(([k, label]) => <label key={k}>{label}<input value={body[k] || ""} onChange={(e) => setBody({ ...body, [k]: e.target.value })} /></label>)}
            <label>Terms (start a heading with #)<textarea rows={12} required value={body.text || ""} onChange={(e) => setBody({ ...body, text: e.target.value })} /></label>
            <p className="sub">Saving cancels any link already sent. Send the new version for signing.</p>
            <button className="btn">Save changes</button>
            {err && <p className="err">{err}</p>}
          </form>
        </Modal>
      )}
    </>
  );
}
