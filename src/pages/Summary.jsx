import { useEffect, useState } from "react";
import { supabase } from "../supabase";
import { sendWhatsApp } from "../whatsapp";
import { find, money, monthlyStatement, thisMonth, unitName } from "../utils";

const total = (rows, key = "amount") => rows.reduce((t, x) => t + Number(x[key]), 0);

// One page for the owner: what came in, what is unpaid, what was spent and which houses are empty
export default function Summary({ d }) {
  const [month, setMonth] = useState(thisMonth);
  const [property, setProperty] = useState("");
  const [expenses, setExpenses] = useState([]);
  const [err, setErr] = useState("");
  useEffect(() => {
    supabase.from("expenses").select("*").then(({ data, error }) => (error ? setErr(error.message) : setExpenses(data)));
  }, []);

  const chosen = d.properties.filter((p) => !property || String(p.id) === property);
  const units = d.units.filter((u) => chosen.some((p) => p.id === u.property_id));
  const leases = d.leases.filter((l) => units.some((u) => u.id === l.unit_id));
  const paid = d.payments.filter((x) => x.paid_on?.startsWith(month) && leases.some((l) => l.id === x.lease_id));
  // Balance at the end of the chosen month, tenant by tenant
  const unpaid = leases.map((l) => {
    const rows = monthlyStatement(l, d).rows.filter((r) => r.month <= month);
    return { l, amount: rows.length ? rows[rows.length - 1].balance : 0 };
  }).filter((x) => x.amount > 0.5).sort((a, b) => b.amount - a.amount);
  const empty = units.filter((u) => !leases.some((l) => l.unit_id === u.id && (l.start_date || "").slice(0, 7) <= month
    && (l.status === "active" || (l.end_date || "").slice(0, 7) > month)));
  const costs = expenses.filter((x) => x.spent_on.startsWith(month) && chosen.some((p) => p.id === x.property_id));
  // Agency fee is charged on rent only, as on the owner statement
  const fee = chosen.reduce((t, p) => {
    const rent = paid.filter((x) => (x.type || "rent") === "rent" && find(d, "units", find(d, "leases", x.lease_id)?.unit_id)?.property_id === p.id);
    return t + Math.round(total(rent) * Number(p.service_fee_pct || 0)) / 100;
  }, 0);
  const collected = total(paid), spent = total(costs), owed = total(unpaid);
  const tenant = (l) => find(d, "tenants", l.tenant_id)?.name;
  const house = (u) => unitName(d, u);

  const title = `${property ? chosen[0]?.name : "All properties"}, ${new Date(`${month}-01`).toLocaleDateString("en-GB", { month: "long", year: "numeric" })}`;
  const figures = [["Collected", collected], ["Agency fee", fee], ["Expenses", spent], ["Due to owner", collected - fee - spent], ["Unpaid", owed]];
  const unpaidLines = unpaid.map((x) => `${house(find(d, "units", x.l.unit_id))} ${tenant(x.l)}: ${money(x.amount)}`);
  const share = () => sendWhatsApp("", [
    `*Monthly summary: ${title}*`, ...figures.map(([k, v]) => `${k}: ${money(v)}`),
    " ", `Empty houses (${empty.length}): ${empty.map(house).join(", ") || "none"}`,
    unpaidLines.length && " ", unpaidLines.length && "Unpaid:", ...unpaidLines,
    costs.length && " ", costs.length && "Expenses:", ...costs.map((x) => `${x.description}: ${money(x.amount)}`),
  ]);

  return (
    <>
      <div className="pagehead"><div><h2>Monthly summary</h2></div></div>
      <div className="toolbar">
        <select value={property} onChange={(e) => setProperty(e.target.value)} aria-label="Property">
          <option value="">All properties</option>
          {d.properties.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} aria-label="Month" />
      </div>
      {err && <p className="err">{err}</p>}
      <div className="card printable">
        <h3>{title}</h3>
        {figures.map(([k, v]) => <p className="row" key={k}><span>{k}</span><b>{money(v)}</b></p>)}
        <h4>Empty houses ({empty.length})</h4>
        <p>{empty.map(house).join(", ") || "None"}</p>
        <h4>Unpaid ({unpaid.length})</h4>
        {unpaid.map((x) => <p className="row" key={x.l.id}><span>{house(find(d, "units", x.l.unit_id))} · {tenant(x.l)}</span><span>{money(x.amount)}</span></p>)}
        <h4>Expenses ({costs.length})</h4>
        {costs.map((x) => <p className="row" key={x.id}><span>{x.description}</span><span>{money(x.amount)}</span></p>)}
        <button type="button" className="btn small" onClick={share}>Share on WhatsApp</button>
        <button type="button" className="btn small" onClick={() => window.print()}>Print or save PDF</button>
      </div>
    </>
  );
}
