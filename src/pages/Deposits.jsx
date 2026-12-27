import { useEffect, useState } from "react";
import { supabase } from "../supabase";
import DataTable from "../components/DataTable";
import { downloadCsv, leaseName, money } from "../utils";

// Deposits held, deducted and refunded, from leases and move-out settlements
export default function Deposits({ d }) {
  const [settled, setSettled] = useState([]);
  const [err, setErr] = useState("");
  useEffect(() => {
    supabase.from("settlements").select("*").then(({ data, error }) => (error ? setErr(error.message) : setSettled(data)));
  }, []);

  const rows = d.leases.map((l) => {
    const s = settled.find((x) => x.lease_id === l.id);
    const deposit = Number(s ? s.deposit : l.deposit) || 0;
    return {
      id: l.id, name: leaseName(d, l), deposit,
      status: s ? "Settled" : l.status === "active" ? "Held" : "Not settled",
      used: s ? Math.max(deposit - Math.max(Number(s.refund), 0), 0) : 0,
      refund: s ? Math.max(Number(s.refund), 0) : 0,
    };
  }).filter((r) => r.deposit > 0);
  const total = (k, list = rows) => list.reduce((t, r) => t + r[k], 0);
  const held = total("deposit", rows.filter((r) => r.status !== "Settled"));

  return (
    <>
      <div className="pagehead"><div><h2>Deposits</h2><p>Held: <b>{money(held)}</b> · Deducted: {money(total("used"))} · Refunds: {money(total("refund"))}</p></div>
        <button type="button" className="btn small" onClick={() => downloadCsv("deposits", [["Tenant", "Status", "Deposit", "Deducted", "Refund"], ...rows.map((r) => [r.name, r.status, r.deposit, r.used, r.refund])])}>Export</button>
      </div>
      {err && <p className="err">{err}</p>}
      <DataTable rows={rows} search={(r) => `${r.name} ${r.status}`} cols={[
        ["Tenant", (r) => r.name], ["Status", (r) => r.status], ["Deposit", (r) => money(r.deposit)],
        ["Deducted", (r) => money(r.used)], ["Refund", (r) => money(r.refund)]]} />
    </>
  );
}
