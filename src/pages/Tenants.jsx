import RowMenu from "../components/RowMenu";
import OldArrears from "../components/OldArrears";
import Inspection from "../components/Inspection";
import RentIncrease from "../components/RentIncrease";
import Documents from "../components/Documents";
import MoveOut from "../components/MoveOut";
import { DeleteButton, EditButton, Modal } from "../components/ui";
import { Fragment, useState } from "react";
import { Agreement } from "../components/Agreement";
import AddForm from "../components/AddForm";
import { supabase } from "../supabase";
import DataTable from "../components/DataTable";
import { TENANT_FIELDS } from "../fields";
import { usePerms } from "../permissions";
import { activeLeases, find, leaseStats, money, occupancy, unitName } from "../utils";

const initials = (name = "") => name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() || "").join("") || "?";
const hue = (name = "") => { let h = 0; for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };

// The property is already chosen; the house and rent are set with "Assign house"
function NewTenant({ propertyId, onDone }) {
  return <AddForm table="tenants" fields={TENANT_FIELDS} defaults={{ property_id: propertyId }} button="Add tenant" onDone={onDone} />;
}

// Same lease, new house: payments, deposit and balance stay with the tenant
function MoveHouse({ d, lease, onClose, onDone }) {
  const [unitId, setUnit] = useState("");
  const [rent, setRent] = useState(lease.rent ?? "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const vacant = d.units.filter((u) => !occupancy(d, u.id));
  const choose = (id) => { setUnit(id); setRent(vacant.find((u) => String(u.id) === id)?.rent ?? lease.rent); };
  const save = async (e) => {
    e.preventDefault();
    setBusy(true); setErr("");
    const changed = Number(rent) !== Number(lease.rent);
    // A planned increase belonged to the old house's rent
    const row = { unit_id: unitId, rent, ...(changed && lease.next_rent_from ? { next_rent: null, next_rent_from: null } : {}) };
    const { data, error } = await supabase.from("leases").update(row).eq("id", lease.id).select("id");
    setBusy(false);
    if (error || !data?.length) return setErr(error?.message || "You don't have permission to move this tenant.");
    onDone();
  };
  return (
    <Modal title={`Move ${find(d, "tenants", lease.tenant_id)?.name || "tenant"} from ${unitName(d, find(d, "units", lease.unit_id))}`} onClose={onClose}>
      <form className="add" onSubmit={save}>
        <div className="field"><label>New house
          <select required value={unitId} onChange={(e) => choose(e.target.value)}>
            <option value="">Choose a vacant house…</option>
            {vacant.map((u) => <option key={u.id} value={u.id}>{unitName(d, u)}</option>)}
          </select>
        </label></div>
        <div className="field"><label>Monthly rent<input type="number" step="any" min="0" required value={rent} onChange={(e) => setRent(e.target.value)} /></label></div>
        <button className="btn" disabled={busy}>{busy ? "Moving…" : "Move"}</button>
      </form>
      {err && <p className="err">{err}</p>}
    </Modal>
  );
}

export default function Tenants({ d, reload }) {
  const [err, setErr] = useState("");
  const [adding, setAdding] = useState(false);
  const [filter, setFilter] = useState("all");
  const [q, setQ] = useState("");
  const [propertyId, setProperty] = useState(() => sessionStorage.getItem("tenantProperty") || "");
  const setPropertyId = (id) => { sessionStorage.setItem("tenantProperty", id); setProperty(id); setFilter("all"); setQ(""); };
  const [order, setOrder] = useState("house");
  const { canWrite, canAdd } = usePerms();

  const leases = activeLeases(d);
  const fields = [...TENANT_FIELDS, ["property_id", "Property", "select", d.properties.map((p) => ({ value: p.id, label: p.name })), true]];
  const propertyName = (id) => d.properties.find((p) => p.id === id)?.name;
  const [contract, setContract] = useState(null);
  const [assigning, setAssigning] = useState(null);
  const [moving, setMoving] = useState(null);
  const [shifting, setShifting] = useState(null);
  const [docs, setDocs] = useState(null);
  const [raising, setRaising] = useState(null);
  const [inspecting, setInspecting] = useState(null);
  const [arrears, setArrears] = useState(null);
  const leaseFields = [
    ["start_date", "Move-in date", "date", [], true], ["bill_from", "Bill rent from (blank = move-in date)", "date"], ["end_date", "End", "date"], ["rent", "Monthly rent", "number", [], true],
    ["deposit", "Deposit", "number"],
  ];
  const info = (t) => {
    const mine = leases.filter((l) => l.tenant_id === t.id);
    const balance = mine.reduce((s, l) => s + leaseStats(l, d.payments, d.charges, d.write_offs).balance, 0);
    return { mine, lease: mine[0] || null, balance, status: !mine.length ? "none" : balance > 0 ? "owing" : "settled" };
  };
  // A tenant belongs to a property through their house, or else the property chosen for them
  const idsOf = (t) => (t.mine.length ? t.mine.map((l) => find(d, "units", l.unit_id)?.property_id) : [t.property_id]);
  const known = (id) => d.properties.some((p) => p.id === id);
  const belongs = (t, id) => (id === "none" ? !idsOf(t).some(known) : idsOf(t).includes(id));
  const everyone = d.tenants.map((t) => ({ ...t, ...info(t) }));
  const all = everyone.filter((t) => belongs(t, propertyId));
  const count = (s) => all.filter((t) => t.status === s).length;
  const totalOwed = all.reduce((s, t) => s + Math.max(t.balance, 0), 0);
  const tabs = [["all", "All", all.length], ["owing", "Owing", count("owing")], ["settled", "Settled", count("settled")], ["none", "No house", count("none")]];

  // Tenants without a house go last
  const houseOf = (t) => (t.lease ? unitName(d, find(d, "units", t.lease.unit_id)) : "\uffff");
  const needle = q.trim().toLowerCase();
  const rows = all
    .filter((t) => filter === "all" || t.status === filter)
    .filter((t) => !needle || `${t.name} ${t.phone || ""} ${t.email || ""}`.toLowerCase().includes(needle))
    .sort((a, b) => (order === "name" ? a.name.localeCompare(b.name) : houseOf(a).localeCompare(houseOf(b), undefined, { numeric: true, sensitivity: "base" })));

  // First screen: pick a property
  if (propertyId !== "none" && !known(propertyId)) {
    const loose = everyone.filter((t) => belongs(t, "none")).length;
    const cards = [...d.properties, ...(loose ? [{ id: "none", name: "No property yet" }] : [])];
    return (
      <>
        <div className="pagehead"><div><h2>Tenants</h2><p>Choose a property to see its tenants and add or edit tenants</p></div></div>
        {!cards.length && <p className="empty">Add a property first, on the Properties page.</p>}
        <div className="pgrid">
          {cards.map((p) => {
            const mine = everyone.filter((t) => belongs(t, p.id));
            const owed = mine.reduce((s, t) => s + Math.max(t.balance, 0), 0);
            return (
              <button key={p.id} className="pcard" style={{ textAlign: "left", cursor: "pointer" }} onClick={() => setPropertyId(p.id)}>
                <b>{p.name}</b>
                <span>{mine.length} tenant{mine.length === 1 ? "" : "s"}</span>
                <span>{owed > 0 ? <span className="badge bad">{money(owed)} owed</span> : <span className="badge ok">Nothing owed</span>}</span>
              </button>
            );
          })}
        </div>
      </>
    );
  }

  return (
    <>
      <button className="link back" onClick={() => setPropertyId("")}>← All properties</button>
      <div className="pagehead">
        <div>
          <h2>{propertyName(propertyId) || "No property yet"}</h2>
          <p>{totalOwed ? `${money(totalOwed)} owed` : "Nothing owed"}</p>
        </div>
        {canAdd("tenants") && propertyId !== "none" && <button className="btn" onClick={() => setAdding(true)}>+ Add tenant</button>}
      </div>

      <div className="toolbar">
        <input className="search" type="search" placeholder="Search by name, phone or email" value={q} onChange={(e) => setQ(e.target.value)} />
        <select aria-label="Sort tenants" value={order} onChange={(e) => setOrder(e.target.value)}>
          <option value="house">Sort by house</option>
          <option value="name">Sort by name</option>
        </select>
        <div className="seg">
          {tabs.map(([k, label, n]) => (
            <button key={k} className={filter === k ? "on" : ""} onClick={() => setFilter(k)}>{label}<span className="n">{n}</span></button>
          ))}
        </div>
      </div>

      {err && <p className="err">{err}</p>}
      <DataTable
        rows={rows}
        empty={d.tenants.length ? "No tenants match this filter." : "No tenants yet. Use “Add tenant” to register your first one."}
        cols={[
          ["Tenant", (t) => (
            <div className="who">
              <span className="avatar" style={{ "--h": hue(t.name) }}>{initials(t.name)}</span>
              <div><b>{t.name}</b><small>{t.phone || t.email || "No contact"}</small></div>
            </div>
          )],
          ["House", (t) => (
            <div>
              {t.mine.length ? t.mine.map((l) => <div key={l.id}>{unitName(d, find(d, "units", l.unit_id))}</div>)
                : <span className="muted">{propertyName(t.property_id) || "No house"}</span>}
            </div>
          )],
          ["Monthly rent", (t) => (t.mine.length ? <div>{t.mine.map((l) => (
            <div key={l.id}>{money(l.rent)}{Number(l.garbage_fee) > 0 && <small className="sub2"> + {money(l.garbage_fee)} garbage</small>}</div>
          ))}</div> : <span className="muted">–</span>)],
          ["Since", (t) => t.lease?.start_date || <span className="muted">–</span>],
          ["Balance", (t) => (
            t.status === "owing" ? <span className="badge bad">{money(t.balance)} owed</span>
              : t.status === "settled" ? <span className="badge ok">Settled</span>
              : <span className="badge muted">No house</span>
          )],
        ]}
        actions={(t) => (
          <RowMenu title={t.name}>
            <EditButton table="tenants" row={t} fields={fields} title="Edit tenant" label="Tenant" onDone={reload} />
            {t.mine.map((l) => {
              const tag = t.mine.length > 1 ? ` (${unitName(d, find(d, "units", l.unit_id))})` : "";
              return (
                <Fragment key={l.id}>
                  <EditButton table="leases" row={l} fields={leaseFields} title="Edit rent and lease" label={`Lease${tag}`} onDone={reload} />
                  <button className="link" onClick={() => setContract(l)}>Agreement{tag}</button>
                  {canAdd("leases") && <button className="link" onClick={() => setInspecting(l)}>Inspection{tag}</button>}
                  {canWrite("charges") && <button className="link" onClick={() => setArrears(l)}>Old arrears{tag}</button>}
                  {canWrite("leases") && <button className="link" onClick={() => setRaising(l)}>Rent increase{tag}</button>}
                  {canWrite("leases") && <button className="link" onClick={() => setShifting(l)}>Move house{tag}</button>}
                  {canWrite("leases") && <button className="link act" onClick={() => setMoving(l)}>Move out{tag}</button>}
                </Fragment>
              );
            })}
            {canWrite("leases") && <button className="link" onClick={() => setDocs(t)}>Documents</button>}
            {!t.mine.length && canAdd("leases") && <button className="link act" onClick={() => setAssigning(t)}>Assign house</button>}
            <DeleteButton table="tenants" id={t.id} onDone={reload} onError={setErr}
              warn="Delete this tenant? This is blocked while they have lease records." />
          </RowMenu>
        )}
      />

      {arrears && <OldArrears d={d} lease={arrears} onClose={() => setArrears(null)} onSaved={reload} />}

      {inspecting && <Inspection d={d} lease={inspecting} onClose={() => setInspecting(null)} />}

      {raising && <RentIncrease d={d} lease={raising} onClose={() => setRaising(null)} onSaved={reload} />}

      {docs && <Documents tenant={docs} onClose={() => setDocs(null)} />}

      {shifting && <MoveHouse d={d} lease={shifting} onClose={() => setShifting(null)} onDone={() => { setShifting(null); reload(); }} />}

      {moving && <MoveOut d={d} lease={moving} onClose={() => setMoving(null)} onDone={() => { setMoving(null); reload(); }} />}

      {assigning && (
        <Modal title={`Assign a house to ${assigning.name}`} onClose={() => setAssigning(null)}>
          <AddForm table="leases" button="Save"
            autofill={(key, row) => (key === "unit_id" ? { rent: find(d, "units", row.unit_id)?.rent ?? "" } : {})} defaults={{ tenant_id: assigning.id }} onDone={() => { setAssigning(null); reload(); }}
            fields={[["unit_id", "House", "select", d.units.filter((u) => !occupancy(d, u.id) && (propertyId === "none" || u.property_id === propertyId)).map((u) => ({ value: u.id, label: unitName(d, u) })), true], ...leaseFields]} />
        </Modal>
      )}
      {contract && <Agreement d={d} lease={contract} onClose={() => setContract(null)} />}
      {adding && (
        <Modal title="Add tenant" onClose={() => setAdding(false)}>
          <NewTenant propertyId={propertyId} onDone={() => { setAdding(false); reload(); }} />
        </Modal>
      )}
    </>
  );
}