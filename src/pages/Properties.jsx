import { useState } from "react";
import AddForm from "../components/AddForm";
import DeleteButton from "../components/DeleteButton";
import EditButton from "../components/EditButton";
import Modal from "../components/Modal";
import { PROPERTY_FIELDS, PROPERTY_TYPES } from "../fields";
import { usePerms } from "../permissions";
import { activeLeases, leaseStats, money, occupancy } from "../utils";

function PropertyIcon({ type }) {
  const common = { width: 22, height: 22, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinejoin: "round", strokeLinecap: "round", "aria-hidden": true };
  return type === "House" ? (
    <svg {...common}><path d="M3 11.5 12 4l9 7.5V20H3z" /><path d="M9.5 20v-6h5v6" /></svg>
  ) : (
    <svg {...common}><rect x="5" y="3" width="14" height="18" rx="1.5" /><path d="M9 7.5h2M13 7.5h2M9 11.5h2M13 11.5h2M10 21v-4h4v4" /></svg>
  );
}

export default function Properties({ d, reload, openProperty }) {
  const [err, setErr] = useState("");
  const [adding, setAdding] = useState(false);
  const [filter, setFilter] = useState("all");
  const [q, setQ] = useState("");
  const [order, setOrder] = useState("az");
  const { canWrite } = usePerms();
  const leases = activeLeases(d);

  const all = d.properties.map((p) => {
    const units = d.units.filter((u) => u.property_id === p.id);
    const unitIds = new Set(units.map((u) => u.id));
    const mine = leases.filter((l) => unitIds.has(l.unit_id));
    return {
      ...p,
      unitCount: units.length,
      occupied: units.filter((u) => occupancy(d, u.id)).length,
      rent: mine.reduce((s, l) => s + Number(l.rent), 0),
      owed: mine.reduce((s, l) => s + Math.max(leaseStats(l, d.payments, d.charges, d.write_offs).balance, 0), 0),
    };
  });

  const totalUnits = all.reduce((s, p) => s + p.unitCount, 0);
  const totalOccupied = all.reduce((s, p) => s + p.occupied, 0);
  const rentRoll = all.reduce((s, p) => s + p.rent, 0);
  const typesPresent = PROPERTY_TYPES.filter((t) => all.some((p) => p.type === t));
  const tabs = [["all", "All", all.length], ...typesPresent.map((t) => [t, t, all.filter((p) => p.type === t).length])];

  const needle = q.trim().toLowerCase();
  const rows = all
    .filter((p) => filter === "all" || p.type === filter)
    .filter((p) => !needle || `${p.name} ${p.address || ""} ${p.type || ""}`.toLowerCase().includes(needle))
    .sort((a, b) => (order === "az" ? 1 : -1) * a.name.localeCompare(b.name, undefined, { numeric: true }));

  return (
    <>
      <div className="pagehead">
        <div>
          <h2>Properties</h2>
          <p>{all.length} {all.length === 1 ? "property" : "properties"} · {totalUnits} units · {totalOccupied} occupied</p>
        </div>
        {canWrite("properties") && <button className="btn" onClick={() => setAdding(true)}>+ Add property</button>}
      </div>

      <div className="stats">
        <div className="stat"><span>Properties</span><b>{all.length}</b><small>In your portfolio</small></div>
        <div className="stat"><span>Units occupied</span><b>{totalOccupied} / {totalUnits}</b><small>{totalUnits ? Math.round((totalOccupied / totalUnits) * 100) : 0}% occupancy</small></div>
        <div className="stat"><span>Monthly rent roll</span><b>{money(rentRoll)}</b><small>From active leases</small></div>
      </div>

      {all.length > 0 && (
        <div className="toolbar">
          <input className="search" type="search" placeholder="Search by name, address or type" value={q} onChange={(e) => setQ(e.target.value)} />
          <select aria-label="Sort properties" value={order} onChange={(e) => setOrder(e.target.value)}>
            <option value="az">Name: A to Z</option>
            <option value="za">Name: Z to A</option>
          </select>
          {tabs.length > 2 && (
            <div className="seg">
              {tabs.map(([k, label, n]) => (
                <button key={k} className={filter === k ? "on" : ""} onClick={() => setFilter(k)}>{label}<span className="n">{n}</span></button>
              ))}
            </div>
          )}
        </div>
      )}

      {err && <p className="err">{err}</p>}

      {all.length === 0 ? (
        <div className="card empty-card">
          <h3>No properties yet</h3>
          <p>Add your first property to start managing its units, tenants and rent.</p>
          {canWrite("properties") && <button className="btn" onClick={() => setAdding(true)}>+ Add property</button>}
        </div>
      ) : rows.length === 0 ? (
        <p className="empty">No properties match your search.</p>
      ) : (
        <div className="pgrid">
          {rows.map((p) => (
            <div className="pcard" key={p.id}>
              <div className="top">
                <span className="icon"><PropertyIcon type={p.type} /></span>
                <div className="title">
                  <button className="link rowlink" onClick={() => openProperty(p.id)}>{p.name}</button>
                  <small>{p.address || "No address added"}</small>
                </div>
                {p.type && <span className="badge muted">{p.type}</span>}
              </div>

              <div className="occ">
                <div className="meter"><i style={{ width: `${p.unitCount ? Math.round((p.occupied / p.unitCount) * 100) : 0}%` }} /></div>
                <span>{p.unitCount ? `${p.occupied} of ${p.unitCount} units occupied` : "No units added yet"}</span>
              </div>

              <dl className="facts">
                <div><dt>Monthly rent</dt><dd>{money(p.rent)}</dd></div>
                <div><dt>Owed</dt><dd>{p.owed > 0 ? <span className="badge bad">{money(p.owed)}</span> : "–"}</dd></div>
                <div><dt>Agency fee</dt><dd>{Number(p.service_fee_pct || 0)}%</dd></div>
                <div><dt>Garbage fee / month</dt><dd>{Number(p.garbage_fee) ? money(p.garbage_fee) : "Not set"}</dd></div>
                <div><dt>Water rate / unit</dt><dd>{Number(p.water_rate) ? money(p.water_rate) : "Not set"}</dd></div>
              </dl>

              <div className="foot">
                <button className="btn small" onClick={() => openProperty(p.id)}>Open</button>
                <span className="acts">
                  <EditButton table="properties" row={p} fields={PROPERTY_FIELDS} title="Edit property" onDone={reload} />
                  <DeleteButton table="properties" id={p.id} onDone={reload} onError={setErr}
                    warn="Delete this property? Its units, leases and payments will be deleted too." />
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      {adding && (
        <Modal title="Add property" onClose={() => setAdding(false)}>
          <AddForm table="properties" fields={PROPERTY_FIELDS} button="Add property" onDone={() => { setAdding(false); reload(); }} />
        </Modal>
      )}
    </>
  );
}