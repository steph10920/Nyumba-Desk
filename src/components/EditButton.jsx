import { useState } from "react";
import AddForm from "./AddForm";
import Modal from "./Modal";
import { usePerms } from "../permissions";

export default function EditButton({ table, row, fields, title = "Edit", label = "Edit", transform, onDone }) {
  const { canWrite } = usePerms();
  const [open, setOpen] = useState(false);
  if (!canWrite(table)) return null;
  const initial = Object.fromEntries(fields.map(([k]) => [k, row[k] ?? ""]));
  return (
    <>
      <button className="link act" onClick={() => setOpen(true)}>{label}</button>
      {open && (
        <Modal title={title} onClose={() => setOpen(false)}>
          <AddForm table={table} fields={fields} initial={initial} editId={row.id} transform={transform} button="Save changes"
            onDone={() => { setOpen(false); onDone(); }} />
        </Modal>
      )}
    </>
  );
}