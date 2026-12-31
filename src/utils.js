export const CUR = "KES"; // change currency here
export const money = (n) => `${CUR} ${Number(n || 0).toLocaleString()}`;
export const find = (d, t, id) => d[t]?.find((r) => r.id === id);

export const unitName = (d, u) => (u ? `${find(d, "properties", u.property_id)?.name || "?"} / ${u.name}` : "–");
export const leaseName = (d, l) =>
  l ? `${unitName(d, find(d, "units", l.unit_id))} – ${find(d, "tenants", l.tenant_id)?.name || "?"}` : "–";

export const activeLeases = (d) => d.leases.filter((l) => l.status === "active");
// The active lease (and tenant) currently living in a unit, if any
export const occupancy = (d, unitId) => {
  const lease = activeLeases(d).find((l) => l.unit_id === unitId);
  return lease ? { lease, tenant: find(d, "tenants", lease.tenant_id) } : null;
};

// Rent and garbage fee that applied in a month ("YYYY-MM"): old amounts are kept in rent_history
export const rateAt = (l, month) =>
  l.next_rent_from && month >= l.next_rent_from ? { ...l, rent: l.next_rent } : (l.rent_history || []).find((h) => month < h.before) || l;
// Billing can start later than move-in, for tenants who were paid up before the app was used
export const billStart = (l) => new Date(l.bill_from || l.start_date || l.created_at);
const monthKey = (l, i) => {
  const s = billStart(l);
  const t = new Date(s.getFullYear(), s.getMonth() + i, 1);
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}`;
};
// Total rent or garbage fee billed over the first `months` months
export const billedFor = (l, months, field = "rent") =>
  Array.from({ length: Math.max(months, 0) }, (_, i) => Number(rateAt(l, monthKey(l, i))[field] || 0)).reduce((a, b) => a + b, 0);
const monthsInclusive = (a, b) => (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth() + 1;
// Rent is treated as due from the lease's start month. Balance > 0 means the tenant is in arrears.
// "owed" is real debt (each category's positive balance, never offset by credit in another category).
// "credit" is money held in categories where the tenant has paid more than was billed.
// "balance" is the net of the two.
// `now` is the date to bill up to; invoices may look one month ahead
export function leaseStats(l, payments, charges = [], writeOffs = [], now = new Date()) {
  const start = billStart(l);
  const end = l.end_date && new Date(l.end_date) < now ? new Date(l.end_date) : now;
  const months = Math.max(monthsInclusive(start, end), 0);
  const sum = (rows) => rows.reduce((t, x) => t + Number(x.amount), 0);
  const bills = charges.filter((c) => c.lease_id === l.id);
  const pays = payments.filter((p) => p.lease_id === l.id);
  const written = sum(writeOffs.filter((w) => w.lease_id === l.id)); // debt the agency cleared as a loss; counts against rent
  const part = (type, billed, credit = 0) => {
    const paid = sum(pays.filter((p) => (p.type || "rent") === type));
    return { billed, paid, credit, balance: billed - paid - credit };
  };
  // Rent and the garbage fee are billed monthly from the start month; water and other bills come from entered charges.
  const parts = {
    rent: part("rent", billedFor(l, months), written),
    water: part("water", sum(bills.filter((c) => c.type === "water"))),
    garbage: part("garbage", billedFor(l, months, "garbage_fee") + sum(bills.filter((c) => c.type === "garbage"))),
    other: part("other", sum(bills.filter((c) => c.type === "other"))),
  };
  const all = Object.values(parts);
  return {
    months, written, parts,
    expected: all.reduce((t, p) => t + p.billed, 0),
    paid: all.reduce((t, p) => t + p.paid, 0),
    balance: all.reduce((t, p) => t + p.balance, 0),
    owed: all.reduce((t, p) => t + Math.max(p.balance, 0), 0),    // real debt, never offset by credits
    credit: all.reduce((t, p) => t + Math.max(-p.balance, 0), 0), // prepaid or misallocated
  };
}
export const owed = (n) => (n > 0 ? money(n) : "–");
export const thisMonth = () => new Date().toLocaleDateString("en-CA").slice(0, 7);

export const daysUntil = (date) => Math.ceil((new Date(date) - new Date()) / 86400000);

import { isNative, shareFile } from "./native";

export function downloadCsv(name, rows) {
  const esc = (x) => `"${String(x ?? "").replace(/^(?=[=@\t\r])/, "'").replace(/"/g, '""')}"`;
  const text = "\uFEFF" + rows.map((r) => r.map(esc).join(",")).join("\n");
  if (isNative) return shareFile(`${name}.csv`, text);
  const blob = new Blob([text], { type: "text/csv" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${name}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

// Kenyan phone numbers to the digits-only form WhatsApp links need: 0712 345 678 and +254712345678 become 254712345678
export function waNumber(raw) {
  let n = String(raw || "").replace(/[^\d+]/g, "");
  if (n.startsWith("+")) n = n.slice(1);
  if (n.startsWith("0")) n = "254" + n.slice(1);
  else if (n.length === 9 && /^[71]/.test(n)) n = "254" + n;
  return /^\d{11,15}$/.test(n) ? n : null;
}

// A lease's money position: "bf" is rent owed from earlier months, "due" is this month's unpaid rent, "balance" is everything owed
export function rentPosition(l, d) {
  const s = leaseStats(l, d.payments, d.charges, d.write_offs);
  const rb = Math.max(s.parts.rent.balance, 0);
  const prevBilled = billedFor(l, s.months - 1);
  const bf = Math.min(rb, Math.max(prevBilled - s.parts.rent.paid - s.parts.rent.credit, 0));
  return { ...s, bf, due: rb - bf };
}

// Month-by-month statement for one lease. Each row: brought forward, billed, paid, written off, and the running balance.
// Positive balance = owed, negative = credit carried into the next month. Rows use the same month count as leaseStats,
// so the last row's balance equals leaseStats(...).balance. Payments dated before the lease start land in the first month;
// anything dated after the last month lands in the last one.
export function monthlyStatement(l, d, upTo) {
  const s = leaseStats(l, d.payments, d.charges, d.write_offs, upTo);
  const keys = Array.from({ length: s.months }, (_, i) => monthKey(l, i));
  // Money paid or charged before the first billed month still has to show
  if (!keys.length && (s.paid || s.expected || s.written)) keys.push(thisMonth());
  if (!keys.length) return { rows: [], billed: 0, paid: 0, written: 0, balance: 0 };

  const rows = keys.map((month) => ({ month, rent: s.months ? Number(rateAt(l, month).rent) || 0 : 0, garbage: s.months ? Number(rateAt(l, month).garbage_fee || 0) : 0, water: 0, other: 0, paid: 0, written: 0 }));
  const at = (date) => {
    const k = String(date || "").slice(0, 7);
    const i = keys.indexOf(k);
    return rows[i >= 0 ? i : k < keys[0] ? 0 : rows.length - 1];
  };

  // Water and other charges: assumes each charge has a month/date field. Adjust the list below to match your charges table.
  for (const c of (d.charges || []).filter((c) => c.lease_id === l.id)) {
    const row = at(c.period || c.month || c.billed_on || c.due_date || c.created_at);
    const type = ["water", "garbage", "other"].includes(c.type) ? c.type : "other";
    row[type] += Number(c.amount) || 0;
  }
  for (const p of d.payments.filter((p) => p.lease_id === l.id)) at(p.paid_on).paid += Number(p.amount) || 0;
  for (const w of (d.write_offs || []).filter((w) => w.lease_id === l.id)) at(w.created_at).written += Number(w.amount) || 0;

  let bal = 0;
  for (const r of rows) {
    r.billed = r.rent + r.garbage + r.water + r.other;
    r.bf = bal;
    bal += r.billed - r.paid - r.written;
    r.balance = bal;
  }
  const sum = (k) => rows.reduce((t, r) => t + r[k], 0);
  return { rows, billed: sum("billed"), paid: sum("paid"), written: sum("written"), balance: bal };
}

// Splits a payment across what is owed: rent first, then garbage, water and other. Any leftover counts as rent paid ahead.
export function allocate(amount, bal) {
  const r2 = (n) => Math.round(n * 100) / 100;
  const out = [];
  let left = amount;
  for (const t of ["rent", "garbage", "water", "other"]) {
    const take = Math.min(Math.max(bal[t] || 0, 0), left);
    if (take > 0.004) { out.push({ type: t, amount: r2(take) }); left -= take; }
  }
  if (left > 0.004) {
    const rent = out.find((x) => x.type === "rent");
    if (rent) rent.amount = r2(rent.amount + left); else out.push({ type: "rent", amount: r2(left) });
  }
  return out;
}