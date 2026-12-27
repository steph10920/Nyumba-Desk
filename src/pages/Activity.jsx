import { useEffect, useState } from "react";
import { supabase } from "../supabase";
import DataTable from "../components/DataTable";

const VERB = { INSERT: "Added", UPDATE: "Edited", DELETE: "Deleted" };
const describe = (r) => {
  const now = r.new_row || r.old_row;
  const changes = r.action === "UPDATE" ? Object.keys(now).filter((k) => JSON.stringify(now[k]) !== JSON.stringify(r.old_row[k])).map((k) => `${k}: ${r.old_row[k]} → ${now[k]}`) : [];
  return changes.join(", ") || [now.name, now.type, now.period, now.paid_on, now.amount].filter(Boolean).join(" · ");
};

export default function Activity({ d }) {
  const [rows, setRows] = useState([]);
  const [err, setErr] = useState("");
  useEffect(() => {
    supabase.from("activity_log").select("*").order("at", { ascending: false }).limit(300)
      .then(({ data, error }) => (error ? setErr(error.message) : setRows(data)));
  }, []);
  const who = (id) => { const p = d.profiles.find((x) => x.id === id); return p?.full_name || p?.email || "System"; };
  return (
    <>
      <div className="pagehead"><div><h2>Activity log</h2><p>The latest 300 changes.</p></div></div>
      {err && <p className="err">{err}</p>}
      <DataTable rows={rows} search={(r) => `${who(r.user_id)} ${r.table_name} ${describe(r)}`} cols={[
        ["When", (r) => new Date(r.at).toLocaleString()], ["Who", (r) => who(r.user_id)],
        ["Action", (r) => `${VERB[r.action]} ${r.table_name}`], ["Details", describe]]} />
    </>
  );
}
