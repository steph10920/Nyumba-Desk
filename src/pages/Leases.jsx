import { useState } from "react";
import { supabase } from "../supabase";
import AddForm from "../components/AddForm";
import Avatar from "../components/Avatar";
import DataTable from "../components/DataTable";
import DeleteButton from "../components/DeleteButton";
import EditButton from "../components/EditButton";
import Modal from "../components/Modal";
import { usePerms } from "../permissions";
import { daysUntil, find, money, occupancy, unitName } from "../utils";

const fmt = (s) => (s ? new Date(`${s}T00:00:00`).toLocaleDateString("en-KE", { day: "numeric", month: "short", year: "numeric" }) : "");

export default function Leases({ d, reload }) {
  const { canWrite } = usePerms();
  const [err, setErr] = useState("");
  const [creating, setCreating] = useState(false);
  const [filter, setFilter] = useState("all");
  const [q, setQ] = useState("");

  const opts = (rows, name) => rows.map((r) => ({ value: r.id, label: name(r) }));
  const tenants = opts(d.tenants, (t) => t.name);
  const fields = (units) => [
    ["unit_id", "Unit", "select", units, true], ["tenant_id", "Tenant", "select", tenants, true],
    ["start_date", "Start", "date", [], true], ["end_date", "End", "date"],
    ["rent", "Monthly rent", "number", [], true], ["garbage_fee", "Monthly garbage fee", "number"], ["deposit", "Deposit", "number"], ["water_rate", "Water rate per unit", "number"],
  ];
  const vacantUnits = opts(d.units.filter((u) => !occupancy(d, u.id)), (u) => unitName(d, u));
  const allUnits = opts(d.units, (u) => unitName(d, u));

  const setStatus = async (id, status) => {
    const { error } = await supabase.from("leases").update({ status }).eq("id", id);
    if (error) setErr(error.message); else reload();
  };

  // A lease is active, ending soon (within 60 days or already past its end date), or ended
  const phase = (l) => (l.status === "ended" ? "ended" : l.end_date && daysUntil(l.end_date) <= 60 ? "ending" : "active");
  const all = d.leases.map((l) => ({ ...l, phase: phase(l) }));
  const live = all.filter((l) => l.status === "active");
  const count = (p) => all.filter((l) => l.phase === p).length;
  const tabs = [["all", "All", all.length], ["active", "Active", live.length], ["ending", "Ending soon", count("ending")], ["ended", "Ended", count("ended")]];

  const needle = q.trim().toLowerCase();
  const rows = all
    .filter((l) => filter === "all" || (filter === "active" ? l.status === "active" : l.phase === filter))
    .filter((l) => !needle || `${unitName(d, find(d, "units", l.unit_id))} ${find(d, "tenants", l.tenant_id)?.name || ""} ${l.status}`.toLowerCase().includes(needle))
    .sort((a, b) => (a.status === b.status ? unitName(d, find(d, "units", a.unit_id)).localeCompare(unitName(d, find(d, "units", b.unit_id))) : a.status === "active" ? -1 : 1));

  const rentRoll = live.reduce((s, l) => s + Number(l.rent) + Number(l.garbage_fee || 0), 0);
  const deposits = live.reduce((s, l) => s + Number(l.deposit || 0), 0);

  const badge = (l) => {
    if (l.phase === "ended") return <span className="badge muted">Ended</span>;
    if (l.phase === "ending") {
      const n = daysUntil(l.end_date);
      return n < 0 ? <span className="badge bad">Past end date</span> : <span className="badge warn">Ends in {n} day{n === 1 ? "" : "s"}</span>;
    }
    return <span className="badge ok">Active</span>;
  };

  return (
    <>
      <div className="pagehead">
        <div>
          <h2>Leases</h2>
          <p>{live.length} active · {count("ended")} ended</p>
        </div>
        {canWrite("leases") && <button className="btn" onClick={() => setCreating(true)}>+ Create lease</button>}
      </div>

      <div className="stats">
        <div className="stat"><span>Active leases</span><b>{live.length}</b><small>Tenants currently renting</small></div>
        <div className="stat"><span>Monthly rent</span><b>{money(rentRoll)}</b><small>Rent plus garbage fees</small></div>
        <div className="stat"><span>Deposits held</span><b>{money(deposits)}</b><small>On active leases</small></div>
        <div className="stat"><span>Ending soon</span><b className={count("ending") ? "neg" : ""}>{count("ending")}</b><small>Within 60 days or past end date</small></div>
      </div>

      <div className="toolbar">
        <input className="search" type="search" placeholder="Search by tenant or unit" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="seg">
          {tabs.map(([k, label, n]) => (
            <button key={k} className={filter === k ? "on" : ""} onClick={() => setFilter(k)}>{label}<span className="n">{n}</span></button>
          ))}
        </div>
      </div>

      {err && <p className="err">{err}</p>}
      <DataTable
        rows={rows}
        empty={all.length ? "No leases match this filter." : "No leases yet. Add a tenant and a unit, then use “Create lease”."}
        cols={[
          ["Tenant", (l) => {
            const name = find(d, "tenants", l.tenant_id)?.name || "";
            return <div className="who"><Avatar name={name} /><div><b>{name}</b><small>{unitName(d, find(d, "units", l.unit_id))}</small></div></div>;
          }],
          ["Term", (l) => (
            <div>{fmt(l.start_date) || "–"} → {l.end_date ? fmt(l.end_date) : "no end date"}</div>
          )],
          ["Rent", (l) => (
            <div>{money(l.rent)}{Number(l.garbage_fee) > 0 && <small className="sub2">+ {money(l.garbage_fee)} garbage</small>}</div>
          )],
          ["Deposit", (l) => (Number(l.deposit) ? money(l.deposit) : <span className="muted">–</span>)],
          ["Status", (l) => badge(l)],
        ]}
        actions={(l) => (
          <>
            <EditButton table="leases" row={l} fields={fields(allUnits)} title="Edit lease" onDone={reload} />
            {canWrite("leases") && (l.status === "active"
              ? <button className="link act" onClick={() => setStatus(l.id, "ended")}>End lease</button>
              : <button className="link act" onClick={() => setStatus(l.id, "active")}>Reactivate</button>)}
            <DeleteButton table="leases" id={l.id} onDone={reload} onError={setErr} warn="Delete this lease? Its payments will be deleted too." />
          </>
        )}
      />

      {creating && (
        <Modal title="Create lease" onClose={() => setCreating(false)}>
          {tenants.length === 0 || vacantUnits.length === 0 ? (
            <p className="sub">{tenants.length === 0 ? "Add a tenant first, on the Tenants page." : "Every unit is occupied. Add a unit, or end a lease to free one up."}</p>
          ) : (
            <AddForm table="leases" button="Create lease" fields={fields(vacantUnits)} onDone={() => { setCreating(false); reload(); }} />
          )}
        </Modal>
      )}
    </>
  );
}