import { useMemo, useState } from "react";
import AddForm from "../components/AddForm";
import DataTable from "../components/DataTable";
import DeleteButton from "../components/DeleteButton";
import EditButton from "../components/EditButton";
import { activeLeases, find, leaseName, money, unitName } from "../utils";

const num = (x) => (x === undefined || x === null || x === "" ? null : Number(x));
const initials = (name = "") => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("") || "?";
const hue = (name = "") => [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);

// Every bill on this page is a water bill. The rate per unit comes from the lease (set under Leases),
// so whoever enters readings only types the previous and current reading.
// The rate is saved on the bill, so changing a lease's rate later does not alter past bills.
const makeWaterBill = (d) => (r) => {
  const row = { ...r, type: "water" };
  if (num(row.amount) !== null) return row;
  if (num(row.prev_reading) === null || num(row.curr_reading) === null)
    throw new Error("Enter the previous and current meter readings, or an amount.");
  if (num(row.curr_reading) < num(row.prev_reading)) throw new Error("The current reading is lower than the previous reading.");
  const rate = num(find(d, "leases", row.lease_id)?.water_rate);
  if (rate === null) throw new Error("This lease has no water rate yet. Set it under Leases first.");
  return { ...row, rate, amount: Math.round((num(row.curr_reading) - num(row.prev_reading)) * rate * 100) / 100 };
};

const monthLabel = (p) => {
  if (!p) return "–";
  const [y, m] = p.split("-");
  return new Date(Number(y), Number(m) - 1, 1).toLocaleDateString(undefined, { month: "short", year: "numeric" });
};

export default function Bills({ d, reload, go }) {
  const [err, setErr] = useState("");
  const [adding, setAdding] = useState(false);
  const [month, setMonth] = useState("all");
  const [show, setShow] = useState("all"); // "all" or "unpaid"
  const asWaterBill = makeWaterBill(d);

  const opts = (rows) => rows.map((l) => ({ value: l.id, label: leaseName(d, l) }));
  const fields = (leases) => [
    ["lease_id", "Lease", "select", leases, true],
    ["period", "Month", "month", [], true],
    ["prev_reading", "Previous reading", "number"],
    ["curr_reading", "Current reading", "number"],
    ["amount", "Amount (or leave blank to calculate)", "number"],
    ["note", "Note"],
  ];

  const all = useMemo(
    () => d.charges.filter((c) => c.type === "water").sort((a, b) => b.period.localeCompare(a.period)),
    [d.charges]
  );

  // Paid status per bill. Water payments are recorded against the lease, so they are applied to
  // that lease's water bills oldest first. A bill is Paid, Partly paid or Unpaid.
  const status = useMemo(() => {
    const out = new Map();
    const byLease = new Map();
    all.forEach((c) => byLease.set(c.lease_id, [...(byLease.get(c.lease_id) || []), c]));
    byLease.forEach((rows, leaseId) => {
      let pool = d.payments
        .filter((p) => p.lease_id === leaseId && (p.type || "rent") === "water")
        .reduce((t, p) => t + (Number(p.amount) || 0), 0);
      [...rows].sort((a, b) => a.period.localeCompare(b.period)).forEach((c) => {
        const amt = Number(c.amount) || 0;
        const paid = Math.min(pool, amt);
        pool -= paid;
        out.set(c.id, { paid, due: Math.max(amt - paid, 0) });
      });
    });
    return out;
  }, [all, d.payments]);
  const dueOf = (c) => status.get(c.id)?.due ?? 0;

  const months = useMemo(() => [...new Set(all.map((c) => c.period))], [all]);
  const bills = all
    .filter((c) => month === "all" || c.period === month)
    .filter((c) => show === "all" || dueOf(c) > 0.004);

  const thisMonth = new Date().toLocaleDateString("en-CA").slice(0, 7);
  const sum = (rows) => rows.reduce((t, c) => t + (Number(c.amount) || 0), 0);
  const usage = (c) => (c.prev_reading != null && c.curr_reading != null ? c.curr_reading - c.prev_reading : null);
  const monthRows = all.filter((c) => c.period === thisMonth);
  const metered = monthRows.filter((c) => usage(c) !== null);
  const units = metered.reduce((t, c) => t + usage(c), 0);
  const maxUse = Math.max(1, ...bills.map((c) => usage(c) || 0));
  const noRate = activeLeases(d).filter((l) => !Number(l.water_rate));
  const missingReading = activeLeases(d).filter((l) => !monthRows.some((c) => c.lease_id === l.id));
  const unpaidBills = all.filter((c) => dueOf(c) > 0.004);
  const unpaidTotal = unpaidBills.reduce((t, c) => t + dueOf(c), 0);

  return (
    <>
      <div className="pagehead">
        <div>
          <h2>Water bills</h2>
          <p>Record meter readings. A bill is marked paid automatically when you record a Water payment under Payments.</p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {go && <button className="btn small" onClick={() => go("payments")}>Record a payment</button>}
          <button className="btn" onClick={() => setAdding((v) => !v)}>{adding ? "Close" : "+ New bill"}</button>
        </div>
      </div>

      <div className="kpis">
        <div className="kpi">
          <span>Billed this month</span>
          <b>{money(sum(monthRows))}</b>
          <small>{monthRows.length} {monthRows.length === 1 ? "bill" : "bills"} for {monthLabel(thisMonth)}</small>
        </div>
        <div className="kpi">
          <span>Water unpaid</span>
          <b className={unpaidTotal > 0.004 ? "neg" : ""}>{money(unpaidTotal)}</b>
          <small>{unpaidBills.length ? `Across ${unpaidBills.length} ${unpaidBills.length === 1 ? "bill" : "bills"}` : "Every water bill is paid"}</small>
        </div>
        <div className="kpi">
          <span>Water used this month</span>
          <b>{units.toLocaleString()} units</b>
          <small>From {metered.length} meter {metered.length === 1 ? "reading" : "readings"}</small>
        </div>
        <div className="kpi">
          <span>Readings still due</span>
          <b className={missingReading.length ? "neg" : ""}>{missingReading.length}</b>
          <small>{missingReading.length ? "Active leases with no bill this month" : "Every active lease is billed"}</small>
        </div>
        <div className="kpi">
          <span>Leases without a rate</span>
          <b className={noRate.length ? "neg" : ""}>{noRate.length}</b>
          <small>{noRate.length ? "Set the water rate under Leases" : "All active leases have a rate"}</small>
        </div>
      </div>

      {adding && (
        <div className="card">
          <div className="head"><h3>New water bill</h3></div>
          <p className="sub">Enter the previous and current meter readings. The amount is worked out using the rate set on the lease.</p>
          <AddForm table="charges" button="Add bill" onDone={() => { reload(); setAdding(false); }} transform={asWaterBill} fields={fields(opts(activeLeases(d)))} />
        </div>
      )}
      {err && <p className="err">{err}</p>}

      <div className="toolbar">
        <div className="seg" role="group" aria-label="Bill status">
          <button className={show === "all" ? "on" : ""} onClick={() => setShow("all")}>All bills<span className="n">{all.length}</span></button>
          <button className={show === "unpaid" ? "on" : ""} onClick={() => setShow("unpaid")}>Unpaid<span className="n">{unpaidBills.length}</span></button>
        </div>
        <select value={month} onChange={(e) => setMonth(e.target.value)} aria-label="Filter by month">
          <option value="all">All months</option>
          {months.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
        </select>
        <span className="muted">{bills.length} shown · {money(sum(bills))}</span>
      </div>

      <DataTable
        rows={bills}
        empty={show === "unpaid" ? "No unpaid water bills." : "No water bills match. Add one or change the month."}
        search={(c) => `${leaseName(d, find(d, "leases", c.lease_id))} ${c.period} ${c.note || ""}`}
        cols={[
          ["Tenant", (c) => {
            const lease = find(d, "leases", c.lease_id);
            const name = find(d, "tenants", lease?.tenant_id)?.name || "Unknown";
            return (
              <div className="who">
                <span className="avatar" style={{ "--h": hue(name) }}>{initials(name)}</span>
                <div><b>{name}</b><small>{unitName(d, find(d, "units", lease?.unit_id))}</small></div>
              </div>
            );
          }],
          ["Month", (c) => monthLabel(c.period)],
          ["Usage", (c) => {
            const u = usage(c);
            if (u === null) return <span className="muted">–</span>;
            return (
              <div className="occ">
                <div className="meter"><i style={{ width: `${Math.max(4, (u / maxUse) * 100)}%` }} /></div>
                <span>{u} units<small className="sub2">{c.prev_reading} → {c.curr_reading}{c.rate != null ? ` @ ${money(c.rate)}` : ""}</small></span>
              </div>
            );
          }],
          ["Amount", (c) => <b>{money(c.amount)}</b>],
          ["Status", (c) => {
            const s = status.get(c.id) || { paid: 0, due: 0 };
            if (s.due <= 0.004) return <span className="badge ok">Paid</span>;
            if (s.paid > 0.004) return <div><span className="badge warn">Partly paid</span><small className="sub2">{money(s.due)} left</small></div>;
            return <span className="badge bad">Unpaid</span>;
          }],
          ["Note", (c) => c.note || <span className="muted">–</span>],
        ]}
        actions={(c) => (
          <>
            <EditButton table="charges" row={c} fields={fields(opts(d.leases))} transform={asWaterBill} title="Edit bill" onDone={reload} />
            <DeleteButton table="charges" id={c.id} onDone={reload} onError={setErr} />
          </>
        )}
      />

    </>
  );
}