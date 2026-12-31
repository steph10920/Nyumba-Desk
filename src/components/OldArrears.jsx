import { useState } from "react";
import { supabase } from "../supabase";
import { Modal } from "./ui";
import { find, money, thisMonth } from "../utils";

export const OLD_NOTE = "Arrears before system";

// What a tenant already owed before the app was used. Kept as one charge per lease.
export default function OldArrears({ d, lease, onClose, onSaved }) {
  const existing = d.charges.find((c) => c.lease_id === lease.id && c.note === OLD_NOTE);
  const [amount, setAmount] = useState(existing ? String(existing.amount) : "");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const save = async (e) => {
    e.preventDefault();
    const value = Number(amount || 0);
    if (value < 0) return setMsg("The amount cannot be negative.");
    setBusy(true);
    const started = (lease.bill_from || lease.start_date || "").slice(0, 7);
    const period = existing?.period || (started > thisMonth() ? started : thisMonth());
    const table = () => supabase.from("charges");
    const res = existing
      ? value > 0 ? await table().update({ amount: value }).eq("id", existing.id).select("id") : await table().delete().eq("id", existing.id).select("id")
      : value > 0 ? await table().insert({ lease_id: lease.id, type: "other", period, amount: value, note: OLD_NOTE }).select("id") : { data: [1] };
    setBusy(false);
    if (res.error || !res.data.length) return setMsg(res.error?.message || "You cannot change this.");
    onSaved();
    onClose();
  };

  return (
    <Modal title={`Old arrears: ${find(d, "tenants", lease.tenant_id)?.name}`} onClose={onClose}>
      <form className="agree-edit" onSubmit={save}>
        <label>Amount owed before you started using the app (KES)
          <input type="number" min="0" step="any" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </label>
        <p>{existing ? `Recorded now: ${money(existing.amount)}. Enter 0 to remove it.` : "Do not include months the app already charges, from the first billed month."}</p>
        <button className="btn" disabled={busy}>Save</button>
        {msg && <p className="err" role="alert">{msg}</p>}
      </form>
    </Modal>
  );
}
