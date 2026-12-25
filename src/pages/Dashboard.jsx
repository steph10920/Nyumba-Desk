import { useState } from "react";
import Avatar from "../components/Avatar";
import DataTable from "../components/DataTable";
import { unitTypeLabel } from "../fields";
import { activeLeases, daysUntil, find, leaseStats, money, occupancy, owed, thisMonth, unitName } from "../utils";

const sum = (rows, f) => rows.reduce((t, x) => t + f(x), 0);
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
const capped = (n) => Math.min(Math.max(n, 0), 100) + "%";

export default function Dashboard({ d, openProperty, go }) {
  const [vacantIn, setVacantIn] = useState(""); // property id, "" means all
  const active = activeLeases(d);
  const month = thisMonth();

  // Rent position per active lease: "arrears b/f" is rent owed from earlier months, "due" is this month's unpaid rent.
  const stats = active.map((l) => {
    const s = leaseStats(l, d.payments, d.charges, d.write_offs);
    const rb = Math.max(s.parts.rent.balance, 0);
    const prevBilled = Math.max(s.months - 1, 0) * Number(l.rent);
    const bf = Math.min(rb, Math.max(prevBilled - s.parts.rent.paid - s.parts.rent.credit, 0));
    return { ...l, ...s, bf, due: rb - bf };
  });
  const propOf = (leaseId) => find(d, "units", find(d, "leases", leaseId)?.unit_id)?.property_id;
  const rentPaid = d.payments.filter((p) => (p.type || "rent") === "rent" && p.paid_on.startsWith(month));
  const feeRate = (propId) => Number(find(d, "properties", propId)?.service_fee_pct || 0) / 100;

  const expected = sum(active, (l) => Number(l.rent));
  const collected = sum(rentPaid, (p) => Number(p.amount));
  const due = sum(stats, (s) => s.due);
  const bf = sum(stats, (s) => s.bf);
  const behind = stats.filter((s) => s.bf > 0).length;
  const profit = sum(rentPaid, (p) => Number(p.amount) * feeRate(propOf(p.lease_id)));
  const loss = due + bf;
  const writeoffs = sum(d.write_offs, (w) => Number(w.amount));
  const position = profit - loss - writeoffs;
  const vacant = d.units.filter((u) => !occupancy(d, u.id));
  const occupiedCount = d.units.length - vacant.length;
  const vacantShown = vacantIn ? vacant.filter((u) => String(u.property_id) === vacantIn) : vacant;
  const vacantRows = vacantIn ? vacantShown : vacantShown.slice(0, 10);
  const openMaint = d.maintenance.filter((m) => m.status !== "done").length;
  const overdue = stats.filter((s) => s.balance > 0).sort((a, b) => b.balance - a.balance);
  const expiring = active.filter((l) => l.end_date && daysUntil(l.end_date) <= 60).sort((a, b) => a.end_date.localeCompare(b.end_date));
  const monthLabel = new Date().toLocaleDateString("en-KE", { month: "long", year: "numeric" });
  const breakdown = (l) => [["Rent", l.parts.rent.balance], ["Water", l.parts.water.balance], ["Garbage", l.parts.garbage.balance], ["Other", l.parts.other.balance]]
    .filter(([, n]) => n > 0).map(([k, n]) => k + " " + Math.round(n).toLocaleString()).join(" · ");

  const byProperty = d.properties.map((p) => {
    const units = d.units.filter((u) => u.property_id === p.id);
    const mine = stats.filter((s) => propOf(s.id) === p.id);
    const got = sum(rentPaid.filter((x) => propOf(x.lease_id) === p.id), (x) => Number(x.amount));
    return {
      id: p.id, name: p.name, units: units.length, occupied: units.filter((u) => occupancy(d, u.id)).length,
      expected: sum(mine, (s) => Number(s.rent)), collected: got, owed: sum(mine, (s) => s.due + s.bf), fee: got * feeRate(p.id),
    };
  });

  // A tile that opens a page when clicked
  const Tile = ({ cls, to, children }) => (go && to ? (
    <button type="button" className={cls + " clickable"} onClick={() => go(to)}>{children}<span className="go" aria-hidden="true">→</span></button>
  ) : (
    <div className={cls}>{children}</div>
  ));
  const Mini = ({ title, value, note, tone, to }) => (
    <Tile cls="stat" to={to}><span>{title}</span><b className={tone}>{value}</b>{note && <small>{note}</small>}</Tile>
  );

  return (
    <>
      <div className="pagehead">
        <div><h2>Dashboard</h2><p>{monthLabel} overview</p></div>
        {go && <button className="btn" onClick={() => go("reminders")}>Send reminders</button>}
      </div>

      {d.properties.length === 0 && go && (
        <div className="card start">
          <h3>Welcome. Let's set up your first property</h3>
          <p className="sub">Four quick steps and your dashboard comes alive.</p>
          <div className="steps">
            <button onClick={() => go("properties")}><b>1</b> Add a property</button>
            <button onClick={() => go("properties")}><b>2</b> Add its units</button>
            <button onClick={() => go("tenants")}><b>3</b> Register tenants</button>
            <button onClick={() => go("tenants")}><b>4</b> Assign a house</button>
          </div>
        </div>
      )}

      <Tile cls={"position " + (position < 0 ? "loss" : "gain")} to="payments">
        <div className="headline">
          <span className="label">Company position</span>
          <b>{position < 0 ? "−" : "+"}{money(Math.abs(position))}</b>
          <em>{position < 0 ? "At a loss" : "In profit"}</em>
        </div>
        <div className="parts">
          <div><small>Agency profit</small><span>{money(profit)}</span></div>
          <i>−</i>
          <div><small>Agency loss</small><span>{money(loss)}</span></div>
          <i>−</i>
          <div><small>Write-offs</small><span>{money(writeoffs)}</span></div>
        </div>
      </Tile>

      <div className="kpis">
        <Tile cls="kpi" to="payments">
          <span>Collected this month</span>
          <b>{money(collected)}</b>
          <div className="meter"><i style={{ width: capped(pct(collected, expected)) }} /></div>
          <small>{pct(collected, expected)}% of {money(expected)} expected</small>
        </Tile>
        <Tile cls="kpi" to="reminders">
          <span>Still to collect</span>
          <b className={loss ? "neg" : ""}>{money(loss)}</b>
          <div className="meter warn"><i style={{ width: capped(pct(due, loss)) }} /></div>
          <small>{money(due)} due this month · {money(bf)} from earlier</small>
        </Tile>
        <Tile cls="kpi" to="properties">
          <span>Occupancy</span>
          <b>{pct(occupiedCount, d.units.length)}%</b>
          <div className="meter"><i style={{ width: capped(pct(occupiedCount, d.units.length)) }} /></div>
          <small>{occupiedCount} of {d.units.length} units · {vacant.length} vacant</small>
        </Tile>
        <Tile cls="kpi" to="payments">
          <span>Agency profit</span>
          <b>{money(profit)}</b>
          <small>Service fee on rent collected this month</small>
        </Tile>
      </div>

      <div className="stats">
        <Mini title="Properties" value={d.properties.length} to="properties" />
        <Mini title="Total units" value={d.units.length} to="properties" />
        <Mini title="Tenants behind" value={behind} note="Owing from earlier months" tone={behind ? "neg" : ""} to="reminders" />
        <Mini title="Write-offs" value={money(writeoffs)} note="Cleared as a loss, permanent" tone={writeoffs ? "neg" : ""} to="payments" />
        <Mini title="Open maintenance" value={openMaint} note="Requests not yet done" to="maintenance" />
      </div>

      <div className="card">
        <div className="head"><h3>Rent by property</h3></div>
        <DataTable
          rows={byProperty}
          empty="No properties yet. Add one on the Properties page."
          cols={[
            ["Property", (p) => <button className="link rowlink" onClick={() => openProperty(p.id)}>{p.name}</button>],
            ["Occupancy", (p) => (
              <div className="occ"><div className="meter"><i style={{ width: capped(pct(p.occupied, p.units)) }} /></div><small>{p.occupied}/{p.units}</small></div>
            )],
            ["Expected rent", (p) => money(p.expected)],
            ["Collected", (p) => money(p.collected)],
            ["Owed", (p) => (p.owed > 0 ? <span className="badge bad">{money(p.owed)}</span> : <span className="muted">–</span>)],
            ["Agency fee", (p) => money(p.fee)],
          ]}
        />
      </div>

      <div className="grid2">
        <div className="card">
          <div className="head">
            <h3>Overdue tenants <span className="count">{overdue.length}</span></h3>
            {go && overdue.length > 0 && <button className="link act" onClick={() => go("reminders")}>Send reminders →</button>}
          </div>
          <DataTable
            rows={overdue.slice(0, 8)}
            empty="No one is behind on rent."
            cols={[
              ["Tenant", (l) => {
                const name = find(d, "tenants", l.tenant_id)?.name || "";
                return <div className="who"><Avatar name={name} /><div><b>{name}</b><small>{unitName(d, find(d, "units", l.unit_id))}</small></div></div>;
              }],
              ["Owes", (l) => <div><span className="badge bad">{money(l.balance)}</span><small className="sub2">{breakdown(l)}</small></div>],
            ]}
          />
          {overdue.length > 8 && <p className="more">and {overdue.length - 8} more. See all on the Reminders page.</p>}
        </div>

        <div className="card">
          <div className="head"><h3>Leases ending within 60 days <span className="count">{expiring.length}</span></h3></div>
          <DataTable
            rows={expiring}
            empty="No leases are about to end."
            cols={[
              ["Tenant", (l) => {
                const name = find(d, "tenants", l.tenant_id)?.name || "";
                return <div className="who"><Avatar name={name} /><div><b>{name}</b><small>{unitName(d, find(d, "units", l.unit_id))}</small></div></div>;
              }],
              ["Ends", (l) => l.end_date],
              ["Time left", (l) => {
                const n = daysUntil(l.end_date);
                return n < 0 ? <span className="badge bad">Ended {-n} days ago</span> : <span className={"badge " + (n <= 14 ? "bad" : "muted")}>{n} days</span>;
              }],
            ]}
          />
        </div>
      </div>

      <div className="card">
        <div className="head">
          <h3>Vacant units <span className="count">{vacantShown.length}</span></h3>
          <select value={vacantIn} onChange={(e) => setVacantIn(e.target.value)} aria-label="Show vacant units for property">
            <option value="">All properties</option>
            {d.properties.map((p) => (
              <option key={p.id} value={p.id}>{p.name} ({vacant.filter((u) => u.property_id === p.id).length} vacant)</option>
            ))}
          </select>
        </div>
        <DataTable
          rows={vacantRows}
          empty={vacantIn ? "No vacant units in this property." : "Every unit is occupied."}
          cols={[["Unit", (u) => unitName(d, u)], ["Type", (u) => unitTypeLabel(u.bedrooms)], ["Listed rent", (u) => money(u.rent)]]}
        />
        {vacantShown.length > vacantRows.length && <p className="more">and {vacantShown.length - vacantRows.length} more. Choose a property to see all of its vacant units.</p>}
      </div>
    </>
  );
}