import { useState } from "react";
import { find, money, unitName } from "../utils";

const total = (rows) => rows.reduce((t, x) => t + Number(x.amount), 0);

// Everything a house has earned and its water readings, across past and present tenants
export default function HouseHistory({ d }) {
  const [property, setProperty] = useState("");
  const houses = d.units
    .filter((u) => !property || String(u.property_id) === property)
    .map((u) => {
      const leases = d.leases.filter((l) => l.unit_id === u.id);
      const ids = new Set(leases.map((l) => l.id));
      const paid = d.payments.filter((p) => ids.has(p.lease_id));
      const water = d.charges.filter((c) => c.type === "water" && ids.has(c.lease_id)).sort((a, b) => b.period.localeCompare(a.period));
      return { u, leases, paid, water };
    });
  return (
    <div className="card">
      <div className="head"><h3>House history</h3></div>
      <div className="toolbar">
        <select value={property} onChange={(e) => setProperty(e.target.value)} aria-label="Property">
          <option value="">All properties</option>
          {d.properties.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <b>Total collected: {money(total(houses.flatMap((h) => h.paid)))}</b>
      </div>
      {houses.map(({ u, leases, paid, water }) => (
        <details className="house" key={u.id}>
          <summary><span>{unitName(d, u)}</span><b>{money(total(paid))}</b></summary>
          <p>Rent {money(total(paid.filter((p) => (p.type || "rent") === "rent")))} · Water {money(total(paid.filter((p) => p.type === "water")))} · Other {money(total(paid.filter((p) => p.type && p.type !== "rent" && p.type !== "water")))}</p>
          <h4>Tenants</h4>
          {leases.map((l) => <p key={l.id}>{find(d, "tenants", l.tenant_id)?.name}: {l.start_date || "?"} to {l.status === "active" ? "now" : l.end_date || "?"}</p>)}
          <h4>Water readings</h4>
          {water.length === 0 && <p>No readings yet.</p>}
          {water.map((c) => <p key={c.id}>{c.period}: {c.prev_reading} → {c.curr_reading} · {money(c.amount)}</p>)}
        </details>
      ))}
    </div>
  );
}
