import { useState } from "react";

// One "Manage" button per row. The actions stay mounted, so their own forms stay open after the menu closes.
export default function RowMenu({ title, children }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={`rowmenu${open ? " open" : ""}`}>
      <button type="button" className="manage" aria-expanded={open} onClick={() => setOpen(true)}>Manage ▾</button>
      {open && <div className="rowmenu-shade" onClick={() => setOpen(false)} />}
      <div className="panel" onClick={(e) => open && e.target.parentElement === e.currentTarget && e.target.tagName === "BUTTON" && setOpen(false)}>
        {open && <p className="panel-title">{title}</p>}
        {children}
        {open && <button type="button" className="panel-close" onClick={() => setOpen(false)}>Close</button>}
      </div>
    </div>
  );
}
