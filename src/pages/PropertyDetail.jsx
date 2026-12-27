import PropertyAgreement from "../components/PropertyAgreement";
import { DeleteButton, EditButton } from "../components/ui";
import { useState } from "react";
import AddForm from "../components/AddForm";
import DataTable from "../components/DataTable";
import { PROPERTY_FIELDS, UNIT_FIELDS, unitTypeLabel } from "../fields";
import { find, money, occupancy } from "../utils";

export default function PropertyDetail({ d, id, reload, back }) {
  const [err, setErr] = useState("");
  const p = find(d, "properties", id);
  if (!p) return <><button className="link back" onClick={back}>← Back to properties</button><p className="empty">This property no longer exists.</p></>;
  const units = d.units.filter((u) => u.property_id === id);
  const occupied = units.filter((u) => occupancy(d, u.id));
  const monthly = occupied.reduce((s, u) => s + Number(occupancy(d, u.id).lease.rent), 0);

  return (
    <>
      <button className="link back" onClick={back}>← Back to properties</button>
      <div className="titlerow">
        <h2>{p.name}</h2>
        <EditButton table="properties" row={p} fields={PROPERTY_FIELDS} title="Edit property" onDone={reload} />
      </div>
      <PropertyAgreement d={d} propertyId={id} />
      <p className="sub">{[p.type, p.address].filter(Boolean).join(" · ") || "No address added"}</p>
      <div className="stats">
        <div className="stat"><b>{occupied.length} / {units.length}</b><span>Units occupied</span></div>
        <div className="stat"><b>{money(monthly)}</b><span>Monthly rent from leases</span></div>
        <div className="stat"><b>{Number(p.garbage_fee) ? money(p.garbage_fee) : "Not set"}</b><span>Garbage fee per month</span></div>
        <div className="stat"><b>{Number(p.water_rate) ? money(p.water_rate) : "Not set"}</b><span>Water rate per unit</span></div>
      </div>

      <AddForm table="units" button="Add unit" defaults={{ property_id: id }} onDone={reload} fields={UNIT_FIELDS} />
      {err && <p className="err">{err}</p>}
      <DataTable
        rows={units}
        empty="No units yet. Add the first unit above."
        search={(u) => `${u.name} ${unitTypeLabel(u.bedrooms)} ${occupancy(d, u.id)?.tenant?.name || ""}`}
        cols={[
          ["Unit", (u) => u.name],
          ["Pay code", (u) => u.pay_code || "–"],
          ["Type", (u) => unitTypeLabel(u.bedrooms)],
          ["Listed rent", (u) => money(u.rent)],
          ["Occupied by", (u) => occupancy(d, u.id)?.tenant?.name || <span className="muted">Vacant</span>],
          ["Lease rent", (u) => { const o = occupancy(d, u.id); return o ? money(o.lease.rent) : "–"; }],
        ]}
        actions={(u) => (
          <>
            <EditButton table="units" row={u} fields={UNIT_FIELDS} title="Edit unit" onDone={reload} />
            <DeleteButton table="units" id={u.id} onDone={reload} onError={setErr}
              warn="Delete this unit? Its leases and payments will be deleted too." />
          </>
        )}
      />
    </>
  );
}