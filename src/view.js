// What the screens show: one property (or all), with names arranged A to Z. A2 comes before A10.
const az = (a, b) => String(a || "").localeCompare(String(b || ""), undefined, { numeric: true, sensitivity: "base" });

export function viewData(d, propertyId) {
  const byName = (rows) => [...rows].sort((a, b) => az(a.name, b.name));
  let properties = byName(d.properties), units = byName(d.units), tenants = byName(d.tenants), leases = d.leases;
  const rank = new Map(properties.map((p, i) => [p.id, i]));
  units.sort((a, b) => rank.get(a.property_id) - rank.get(b.property_id)); // by property, then house
  const chosen = properties.find((p) => String(p.id) === propertyId);
  if (chosen) {
    properties = [chosen];
    units = units.filter((u) => u.property_id === chosen.id);
  }
  const unitIds = new Set(units.map((u) => u.id));
  const tenantName = new Map(tenants.map((t) => [t.id, t.name]));
  if (chosen) leases = leases.filter((l) => unitIds.has(l.unit_id));
  // House order (by property, then H1, H2 ... H11), so every list and dropdown built from leases follows it
  const houseRank = new Map(units.map((u, i) => [u.id, i]));
  leases = [...leases].sort((a, b) => (houseRank.get(a.unit_id) ?? Infinity) - (houseRank.get(b.unit_id) ?? Infinity) || az(tenantName.get(a.tenant_id), tenantName.get(b.tenant_id)));
  if (!chosen) return { ...d, properties, units, tenants, leases };

  const leaseIds = new Set(leases.map((l) => l.id));
  const housed = new Set(leases.map((l) => l.tenant_id));
  const ofLease = (rows = []) => rows.filter((r) => leaseIds.has(r.lease_id));
  return {
    ...d, properties, units, leases,
    tenants: tenants.filter((t) => housed.has(t.id) || t.property_id === chosen.id),
    payments: ofLease(d.payments), charges: ofLease(d.charges), write_offs: ofLease(d.write_offs),
    maintenance: (d.maintenance || []).filter((m) => unitIds.has(m.unit_id)),
  };
}
