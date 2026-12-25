import { useState } from "react";
import { supabase } from "../supabase";
import AddForm from "../components/AddForm";
import DataTable from "../components/DataTable";
import DeleteButton from "../components/DeleteButton";
import EditButton from "../components/EditButton";
import { usePerms } from "../permissions";
import { STATUSES } from "../fields";
import { find, money, unitName } from "../utils";

export default function Maintenance({ d, reload }) {
  const { canWrite } = usePerms();
  const [err, setErr] = useState("");
  const units = d.units.map((u) => ({ value: u.id, label: unitName(d, u) }));
  const fields = [["unit_id", "Unit", "select", units, true], ["issue", "Issue", "text", [], true], ["status", "Status", "select", STATUSES], ["cost", "Cost", "number"]];

  const setStatus = async (id, status) => {
    const { error } = await supabase.from("maintenance").update({ status }).eq("id", id);
    if (error) setErr(error.message); else reload();
  };

  return (
    <>
      <h2>Maintenance requests</h2>
      <AddForm table="maintenance" button="Add request" onDone={reload} fields={fields} />
      {err && <p className="err">{err}</p>}
      <DataTable
        rows={d.maintenance}
        empty="No maintenance requests. That's good news."
        search={(m) => `${unitName(d, find(d, "units", m.unit_id))} ${m.issue} ${m.status}`}
        cols={[
          ["Unit", (m) => unitName(d, find(d, "units", m.unit_id))],
          ["Issue", (m) => m.issue],
          ["Status", (m) => (
            <select value={m.status} disabled={!canWrite("maintenance")} onChange={(e) => setStatus(m.id, e.target.value)}>
              {STATUSES.map((s) => <option key={s}>{s}</option>)}
            </select>
          )],
          ["Cost", (m) => (m.cost ? money(m.cost) : "–")],
        ]}
        actions={(m) => (
          <>
            <EditButton table="maintenance" row={m} fields={fields} title="Edit request" onDone={reload} />
            <DeleteButton table="maintenance" id={m.id} onDone={reload} onError={setErr} />
          </>
        )}
      />
    </>
  );
}