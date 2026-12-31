import { ask } from "../popups";
import { useEffect } from "react";
import { useState } from "react";
import AddForm from "./AddForm";
import { usePerms } from "../permissions";
import { supabase } from "../supabase";

export function Modal({ title, onClose, children }) {
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="overlay" onClick={onClose}>
      <div className="modal" role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="link x" onClick={onClose} aria-label="Close">✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

const initials = (name = "") => name.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase() || "").join("") || "?";
const hue = (name = "") => { let h = 0; for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };

// A round badge with the person's initials, in a colour chosen from their name
export function Avatar({ name }) {
  return <span className="avatar" style={{ "--h": hue(name) }}>{initials(name)}</span>;
}

export function EditButton({ table, row, fields, title = "Edit", label = "Edit", transform, onDone }) {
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

export function DeleteButton({ table, id, onDone, onError, warn = "Delete this record?" }) {
  const { canWrite } = usePerms();
  if (!canWrite(table)) return null;
  const go = async () => {
    if (!(await ask(warn, { title: "Delete", ok: "Delete", danger: true }))) return;
    const { error } = await supabase.from(table).delete().eq("id", id);
    if (error) onError?.(error.code === "23503" ? "This cannot be deleted because other records, such as a lease, payment or bill, depend on it." : error.message);
    else onDone();
  };
  return <button className="link danger" onClick={go}>Delete</button>;
}
