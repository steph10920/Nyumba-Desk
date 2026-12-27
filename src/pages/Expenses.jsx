import { useCallback, useEffect, useState } from "react";
import { supabase } from "../supabase";
import AddForm from "../components/AddForm";
import { DeleteButton } from "../components/ui";
import { find, money, thisMonth } from "../utils";

export default function Expenses({ d }) {
  const [rows, setRows] = useState([]);
  const [month, setMonth] = useState(thisMonth);
  const [property, setProperty] = useState("");
  const [err, setErr] = useState("");
  const load = useCallback(async () => {
    const { data, error } = await supabase.from("expenses").select("*").order("spent_on");
    if (error) setErr(error.message); else setRows(data);
  }, []);
  useEffect(() => { load(); }, [load]);
  const sum = (list) => list.reduce((t, x) => t + Number(x.amount), 0);
  const p = find(d, "properties", property) || d.properties.find((x) => String(x.id) === property);
  const propertyOf = (leaseId) => String(find(d, "units", find(d, "leases", leaseId)?.unit_id)?.property_id);
  const paid = d.payments.filter((x) => x.paid_on.startsWith(month) && propertyOf(x.lease_id) === property);
  const costs = rows.filter((x) => String(x.property_id) === property && x.spent_on.startsWith(month));
  const collected = sum(paid);
  // The agency fee is charged on rent only, not on water or garbage
  const fee = Math.round(sum(paid.filter((x) => (x.type || "rent") === "rent")) * Number(p?.service_fee_pct || 0)) / 100;
  return (
    <>
      <div className="pagehead"><div><h2>Expenses and owner statements</h2></div></div>
      <AddForm table="expenses" button="Add expense" onDone={load} fields={[
        ["property_id", "Property", "select", d.properties.map((x) => ({ value: x.id, label: x.name })), true],
        ["spent_on", "Date", "date", [], true], ["description", "Description", "text", [], true], ["amount", "Amount", "number", [], true]]} />
      <div className="toolbar">
        <select value={property} onChange={(e) => setProperty(e.target.value)} aria-label="Property">
          <option value="">Choose a property for its statement…</option>
          {d.properties.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
        </select>
        <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} aria-label="Month" />
      </div>
      {err && <p className="err">{err}</p>}
      {p && (
        <div className="card printable">
          <h3>Owner statement: {p.name}, {month}</h3>
          <p>Collected: <b>{money(collected)}</b></p>
          <p>Agency fee ({Number(p.service_fee_pct || 0)}% of rent): {money(fee)}</p>
          {costs.map((x) => <p key={x.id}>{x.spent_on} {x.description}: {money(x.amount)} <DeleteButton table="expenses" id={x.id} onDone={load} onError={setErr} /></p>)}
          <p>Total expenses: {money(sum(costs))}</p>
          <p><b>Due to owner: {money(collected - fee - sum(costs))}</b></p>
          <button className="btn small" onClick={() => window.print()}>Print statement</button>
        </div>
      )}
    </>
  );
}
