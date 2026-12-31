import HouseHistory from "../components/HouseHistory";
import { useMemo, useState } from "react";
import { PAY_TYPES, typeLabel } from "../fields";
import { activeLeases, downloadCsv, find, leaseName, leaseStats, money, occupancy, owed, unitName } from "../utils";

const today = new Date().toLocaleDateString("en-CA");
const fmt = (s) => (s ? new Date(s).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "–");
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const sum = (rows, f = (x) => x.amount) => rows.reduce((t, r) => t + (Number(f(r)) || 0), 0);

export default function Reports({ d }) {
  const [tab, setTab] = useState("statement");
  const [leaseId, setLeaseId] = useState("");
  const [from, setFrom] = useState(`${new Date().getFullYear()}-01-01`);
  const [to, setTo] = useState(today);
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [propertyId, setPropertyId] = useState("all");
  const cfg = d.workspace_settings?.[0] || {};

  // Property filter: every report below respects it
  const properties = d.properties || [];
  const propOf = (l) => find(d, "units", l?.unit_id)?.property_id;
  const inProp = (l) => propertyId === "all" || propOf(l) === propertyId;
  const propName = propertyId === "all" ? "All properties" : find(d, "properties", propertyId)?.name || "";

  const leases = useMemo(() => d.leases.filter(inProp).sort((a, b) => leaseName(d, a).localeCompare(leaseName(d, b), undefined, { numeric: true })), [d, propertyId]);
  const stats = (l) => ({ ...l, ...leaseStats(l, d.payments, d.charges, d.write_offs) });

  const tabs = [["statement", "Tenant statement"], ["collections", "Collections"], ["arrears", "Arrears"], ["occupancy", "Occupancy"]];

  // ---------- Tenant statement ----------
  const lease = leases.find((l) => l.id === leaseId);
  const tenant = find(d, "tenants", lease?.tenant_id);
  const unit = find(d, "units", lease?.unit_id);
  const pays = lease
    ? d.payments.filter((p) => p.lease_id === lease.id && p.paid_on >= from && p.paid_on <= to).sort((a, b) => a.paid_on.localeCompare(b.paid_on))
    : [];
  const bills = lease
    ? d.charges.filter((c) => c.lease_id === lease.id && c.period >= from.slice(0, 7) && c.period <= to.slice(0, 7)).sort((a, b) => a.period.localeCompare(b.period))
    : [];
  const st = lease ? stats(lease) : null;
  const latestWater = lease
    ? d.charges.filter((c) => c.lease_id === lease.id && c.type === "water" && c.curr_reading != null).sort((a, b) => b.period.localeCompare(a.period))[0]
    : null;
  let running = 0;

  const exportStatement = () => downloadCsv(`statement-${(tenant?.name || "tenant").replace(/\s+/g, "-")}`, [
    ["Tenant", tenant?.name], ["Unit", unitName(d, unit)], ["Moved in", lease?.start_date], ["Lease ends", lease?.end_date || "Open-ended"],
    ["Current rent", lease?.rent], ["Garbage fee", lease?.garbage_fee], ["Water rate per unit", lease?.water_rate], ["Deposit", lease?.deposit],
    [],
    ["Date", "For", "Method", "Reference", "Amount"],
    ...pays.map((p) => [p.paid_on, typeLabel(p.type || "rent"), p.method, p.reference, p.amount]),
    [],
    ["Total paid", "", "", "", sum(pays)],
    ["Balance now", "", "", "", st?.balance ?? 0],
  ]);

  // ---------- Collections ----------
  const years = [...new Set([String(new Date().getFullYear()), ...d.payments.map((p) => p.paid_on.slice(0, 4))])].sort().reverse();
  const yearPays = d.payments.filter((p) => p.paid_on.startsWith(year) && inProp(find(d, "leases", p.lease_id)));
  const typeKeys = PAY_TYPES.map((t) => t.value);
  const byMonth = MONTHS.map((m, i) => {
    const key = `${year}-${String(i + 1).padStart(2, "0")}`;
    const rows = yearPays.filter((p) => p.paid_on.startsWith(key));
    const parts = Object.fromEntries(typeKeys.map((k) => [k, sum(rows.filter((p) => (p.type || "rent") === k))]));
    return { m, parts, total: sum(rows), count: rows.length };
  });
  const maxMonth = Math.max(1, ...byMonth.map((r) => r.total));
  const byProperty = properties.map((pr) => {
    const rows = yearPays.filter((p) => find(d, "units", find(d, "leases", p.lease_id)?.unit_id)?.property_id === pr.id);
    return { name: pr.name, total: sum(rows), count: rows.length };
  }).sort((a, b) => b.total - a.total);

  const exportCollections = () => downloadCsv(`collections-${year}`, [
    ["Month", ...PAY_TYPES.map((t) => t.label), "Total", "Payments"],
    ...byMonth.map((r) => [r.m, ...typeKeys.map((k) => r.parts[k]), r.total, r.count]),
  ]);

  // ---------- Arrears ----------
  const arrears = useMemo(() => activeLeases(d).filter(inProp).map(stats).sort((a, b) => b.balance - a.balance), [d, propertyId]);
  const owing = arrears.filter((l) => l.balance > 0);
  const exportArrears = () => downloadCsv("arrears-report", [
    ["Tenant", "Unit", "Rent owed", "Water owed", "Garbage owed", "Other owed", "Total balance"],
    ...arrears.map((l) => [find(d, "tenants", l.tenant_id)?.name, unitName(d, find(d, "units", l.unit_id)), l.parts.rent.balance, l.parts.water.balance, l.parts.garbage.balance, l.parts.other.balance, l.balance]),
  ]);

  // ---------- Occupancy ----------
  const unitsRows = d.units.filter((u) => propertyId === "all" || u.property_id === propertyId).map((u) => {
    const l = occupancy(d, u.id);
    return { u, l, tenant: find(d, "tenants", l?.tenant_id), property: find(d, "properties", u.property_id)?.name };
  });
  const occupied = unitsRows.filter((r) => r.l).length;
  const potential = sum(unitsRows, (r) => r.u.rent);
  const actual = sum(unitsRows.filter((r) => r.l), (r) => r.u.rent);
  const exportOccupancy = () => downloadCsv("occupancy", [
    ["Property", "Unit", "Status", "Tenant", "Rent"],
    ...unitsRows.map((r) => [r.property, unitName(d, r.u), r.l ? "Occupied" : "Vacant", r.tenant?.name, r.u.rent]),
  ]);

  return (
    <>
      <HouseHistory d={d} />
      <div className="pagehead">
        <div>
          <h2>Reports</h2>
          <p>Statements, collections, arrears and occupancy. Choose a property, then print or export to CSV.</p>
        </div>
        <button className="btn" onClick={() => window.print()}>Print this report</button>
      </div>

      <div className="toolbar">
        <div className="seg" role="group" aria-label="Report type">
          {tabs.map(([k, l]) => <button key={k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{l}</button>)}
        </div>
        <label style={{ display: "flex", alignItems: "center", gap: 8, color: "var(--muted)", fontSize: 13 }}>
          Property
          <select value={propertyId} onChange={(e) => { setPropertyId(e.target.value); setLeaseId(""); }}>
            <option value="all">All properties</option>
            {properties.map((pr) => <option key={pr.id} value={pr.id}>{pr.name}</option>)}
          </select>
        </label>
      </div>

      {tab === "statement" && (
        <>
          <div className="card">
            <form className="add" onSubmit={(e) => e.preventDefault()} style={{ border: 0, padding: 0, margin: 0 }}>
              <label>Tenant
                <select value={leaseId} onChange={(e) => { setLeaseId(e.target.value); const l = leases.find((x) => x.id === e.target.value); if (l?.start_date) setFrom(l.start_date); }} style={{ minWidth: 240 }}>
                  <option value="">Choose a tenant…</option>
                  {leases.map((l) => <option key={l.id} value={l.id}>{find(d, "tenants", l.tenant_id)?.name || "Unknown"} ({unitName(d, find(d, "units", l.unit_id))}){l.status !== "active" ? " – ended" : ""}</option>)}
                </select>
              </label>
              <label>From<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
              <label>To<input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
              <button type="button" className="btn small" disabled={!lease} onClick={exportStatement}>Export CSV</button>
            </form>
          </div>

          {!lease ? (
            <p className="empty">Choose a tenant above to see their payment statement.</p>
          ) : (
            <div className="card printable">
              <div className="head">
                <div>
                  <p className="receipt-brand">{cfg.company_name || "Nyumba Desk"}</p>
                  <h3>Payment statement</h3>
                </div>
                <span className="muted">{fmt(from)} – {fmt(to)}</span>
              </div>
              <div className="kpis">
                <div className="kpi"><span>Property</span><b style={{ fontSize: 18 }}>{find(d, "properties", unit?.property_id)?.name || "–"}</b><small>{unitName(d, unit)}</small></div>
                <div className="kpi"><span>Tenant</span><b style={{ fontSize: 18 }}>{tenant?.name || "–"}</b><small>{tenant?.phone || "No phone number"}</small></div>
                <div className="kpi"><span>Paid in this period</span><b>{money(sum(pays))}</b><small>{pays.length} {pays.length === 1 ? "payment" : "payments"}</small></div>
                <div className="kpi">
                  <span>Balance today</span>
                  <b className={st.balance > 0 ? "neg" : ""}>{st.balance > 0 ? money(st.balance) : st.balance < 0 ? `${money(-st.balance)} ahead` : "Settled"}</b>
                  <small>Rent {money(st.parts.rent.balance)} · Water {money(st.parts.water.balance)} · Garbage {money(st.parts.garbage.balance)}</small>
                </div>
              </div>

              <h3 style={{ margin: "16px 0 8px" }}>Tenancy details</h3>
              <dl className="facts">
                <div><dt>Moved in</dt><dd>{fmt(lease.start_date)}</dd></div>
                <div><dt>Lease ends</dt><dd>{lease.end_date ? fmt(lease.end_date) : "Open-ended"}</dd></div>
                <div><dt>Status</dt><dd>{lease.status === "active" ? "Active" : "Ended"}</dd></div>
                <div><dt>Current rent</dt><dd>{money(lease.rent)} / month</dd></div>
                <div><dt>Garbage fee</dt><dd>{Number(lease.garbage_fee) ? `${money(lease.garbage_fee)} / month` : "–"}</dd></div>
                <div><dt>Water rate</dt><dd>{Number(lease.water_rate) ? `${money(lease.water_rate)} / unit` : "–"}</dd></div>
                <div><dt>Deposit</dt><dd>{Number(lease.deposit) ? money(lease.deposit) : "–"}</dd></div>
                <div><dt>Current meter reading</dt><dd>{latestWater ? `${latestWater.curr_reading} (${latestWater.period})` : "–"}</dd></div>
              </dl>

              <h3 style={{ margin: "16px 0 8px" }}>Payments</h3>
              <div className="tablewrap">
                <table>
                  <thead><tr><th>Date</th><th>For</th><th>Method</th><th>Reference</th><th>Amount</th><th>Running total</th></tr></thead>
                  <tbody>
                    {pays.length === 0 && <tr><td colSpan="6" className="muted">No payments in this period.</td></tr>}
                    {pays.map((p) => { running += Number(p.amount) || 0; return (
                      <tr key={p.id}>
                        <td>{fmt(p.paid_on)}</td>
                        <td>{typeLabel(p.type || "rent")}</td>
                        <td>{p.method || "–"}</td>
                        <td>{p.reference || "–"}</td>
                        <td><b>{money(p.amount)}</b></td>
                        <td>{money(running)}</td>
                      </tr>
                    ); })}
                  </tbody>
                </table>
              </div>

              {bills.length > 0 && (
                <>
                  <h3 style={{ margin: "16px 0 8px" }}>Bills in this period</h3>
                  <div className="tablewrap">
                    <table>
                      <thead><tr><th>Month</th><th>Type</th><th>Readings</th><th>Amount</th></tr></thead>
                      <tbody>
                        {bills.map((c) => (
                          <tr key={c.id}>
                            <td>{c.period}</td>
                            <td>{typeLabel(c.type)}</td>
                            <td>{c.prev_reading != null && c.curr_reading != null ? `${c.prev_reading} → ${c.curr_reading}` : "–"}</td>
                            <td><b>{money(c.amount)}</b></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          )}
        </>
      )}

      {tab === "collections" && (
        <div className="printable">
          <p className="muted" style={{ margin: "0 0 10px" }}>Property: {propName}</p>
          <div className="toolbar">
            <select value={year} onChange={(e) => setYear(e.target.value)} aria-label="Year">
              {years.map((y) => <option key={y}>{y}</option>)}
            </select>
            <button className="btn small" onClick={exportCollections}>Export CSV</button>
          </div>
          <div className="kpis">
            <div className="kpi"><span>Collected in {year}</span><b>{money(sum(yearPays))}</b><small>{yearPays.length} payments</small></div>
            <div className="kpi"><span>Best month</span><b>{maxMonth > 1 ? byMonth.find((r) => r.total === maxMonth).m : "–"}</b><small>{maxMonth > 1 ? money(maxMonth) : "No payments yet"}</small></div>
            <div className="kpi"><span>Monthly average</span><b>{money(sum(yearPays) / (year === String(new Date().getFullYear()) ? new Date().getMonth() + 1 : 12))}</b><small>Over the months so far</small></div>
          </div>
          <div className="card">
            <div className="head"><h3>Collections by month</h3></div>
            <div className="tablewrap" style={{ margin: 0, border: 0 }}>
              <table>
                <thead><tr><th>Month</th>{PAY_TYPES.map((t) => <th key={t.value}>{t.label}</th>)}<th>Total</th><th style={{ minWidth: 140 }}></th></tr></thead>
                <tbody>
                  {byMonth.map((r) => (
                    <tr key={r.m}>
                      <td>{r.m}</td>
                      {typeKeys.map((k) => <td key={k}>{r.parts[k] ? money(r.parts[k]) : <span className="muted">–</span>}</td>)}
                      <td><b>{money(r.total)}</b></td>
                      <td><div className="meter"><i style={{ width: `${(r.total / maxMonth) * 100}%` }} /></div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          {propertyId === "all" && byProperty.length > 0 && (
            <div className="card">
              <div className="head"><h3>Collections by property</h3></div>
              <div className="tablewrap" style={{ margin: 0, border: 0 }}>
                <table>
                  <thead><tr><th>Property</th><th>Payments</th><th>Collected</th></tr></thead>
                  <tbody>{byProperty.map((r) => <tr key={r.name}><td><b>{r.name}</b></td><td>{r.count}</td><td>{money(r.total)}</td></tr>)}</tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === "arrears" && (
        <div className="printable">
          <p className="muted" style={{ margin: "0 0 10px" }}>Property: {propName}</p>
          <div className="toolbar">
            <button className="btn small" onClick={exportArrears}>Export CSV</button>
          </div>
          <div className="kpis">
            <div className="kpi"><span>Total owed</span><b className={owing.length ? "neg" : ""}>{money(sum(owing, (l) => l.balance))}</b><small>{owing.length} of {arrears.length} active leases</small></div>
            <div className="kpi"><span>Rent owed</span><b>{money(sum(arrears, (l) => Math.max(0, l.parts.rent.balance)))}</b></div>
            <div className="kpi"><span>Water owed</span><b>{money(sum(arrears, (l) => Math.max(0, l.parts.water.balance)))}</b></div>
            <div className="kpi"><span>Garbage owed</span><b>{money(sum(arrears, (l) => Math.max(0, l.parts.garbage.balance)))}</b></div>
          </div>
          <div className="card">
            <div className="head"><h3>Arrears by tenant</h3></div>
            <div className="tablewrap" style={{ margin: 0, border: 0 }}>
              <table>
                <thead><tr><th>Tenant</th><th>Unit</th><th>Rent</th><th>Water</th><th>Garbage</th><th>Balance</th></tr></thead>
                <tbody>
                  {arrears.length === 0 && <tr><td colSpan="6" className="muted">No active leases.</td></tr>}
                  {arrears.map((l) => (
                    <tr key={l.id}>
                      <td><b>{find(d, "tenants", l.tenant_id)?.name}</b></td>
                      <td>{unitName(d, find(d, "units", l.unit_id))}</td>
                      <td>{owed(l.parts.rent.balance)}</td>
                      <td>{owed(l.parts.water.balance)}</td>
                      <td>{owed(l.parts.garbage.balance)}</td>
                      <td>{l.balance > 0 ? <span className="badge bad">{money(l.balance)} owed</span> : l.balance < 0 ? <span className="badge ok">{money(-l.balance)} ahead</span> : <span className="badge muted">Settled</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === "occupancy" && (
        <div className="printable">
          <p className="muted" style={{ margin: "0 0 10px" }}>Property: {propName}</p>
          <div className="toolbar">
            <button className="btn small" onClick={exportOccupancy}>Export CSV</button>
          </div>
          <div className="kpis">
            <div className="kpi">
              <span>Occupancy</span>
              <b>{unitsRows.length ? Math.round((occupied / unitsRows.length) * 100) : 0}%</b>
              <div className="meter"><i style={{ width: `${unitsRows.length ? (occupied / unitsRows.length) * 100 : 0}%` }} /></div>
              <small>{occupied} occupied · {unitsRows.length - occupied} vacant</small>
            </div>
            <div className="kpi"><span>Rent roll (occupied)</span><b>{money(actual)}</b><small>Per month</small></div>
            <div className="kpi"><span>Potential rent (all units)</span><b>{money(potential)}</b><small>Per month</small></div>
            <div className="kpi"><span>Rent lost to vacancy</span><b className={potential - actual ? "neg" : ""}>{money(potential - actual)}</b><small>Per month</small></div>
          </div>
          <div className="card">
            <div className="head"><h3>Units</h3></div>
            <div className="tablewrap" style={{ margin: 0, border: 0 }}>
              <table>
                <thead><tr><th>Property</th><th>Unit</th><th>Status</th><th>Tenant</th><th>Rent</th></tr></thead>
                <tbody>
                  {unitsRows.length === 0 && <tr><td colSpan="5" className="muted">No units yet.</td></tr>}
                  {unitsRows.map(({ u, l, tenant: t, property }) => (
                    <tr key={u.id}>
                      <td>{property || "–"}</td>
                      <td><b>{unitName(d, u)}</b></td>
                      <td><span className={`badge ${l ? "ok" : "muted"}`}>{l ? "Occupied" : "Vacant"}</span></td>
                      <td>{t?.name || <span className="muted">–</span>}</td>
                      <td>{money(u.rent)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </>
  );
}