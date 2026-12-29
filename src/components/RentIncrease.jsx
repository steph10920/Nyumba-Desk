import { useState } from "react";
import { supabase } from "../supabase";
import { Modal } from "./ui";
import { sendWhatsApp } from "../whatsapp";
import { find, money, unitName } from "../utils";

const monthName = (m) => new Date(`${m}-01`).toLocaleDateString("en-GB", { month: "long", year: "numeric" });

export default function RentIncrease({ d, lease, onClose, onSaved }) {
  const now = new Date();
  const nextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1).toLocaleDateString("en-CA").slice(0, 7);
  const [plan, setPlan] = useState({ rent: lease.next_rent || "", from: lease.next_rent_from || nextMonth });
  const [saved, setSaved] = useState(!!lease.next_rent);
  const [msg, setMsg] = useState("");
  const tenant = find(d, "tenants", lease.tenant_id);

  const write = async (values) => {
    const { data, error } = await supabase.from("leases").update(values).eq("id", lease.id).select("id");
    if (error || !data.length) { setMsg(error?.message || "You cannot change this lease."); return false; }
    onSaved();
    return true;
  };
  const save = async (e) => {
    e.preventDefault();
    if (plan.from < nextMonth) return setMsg("Choose next month or later.");
    if (!(Number(plan.rent) > 0)) return setMsg("Enter the new rent.");
    if (await write({ next_rent: Number(plan.rent), next_rent_from: plan.from })) { setSaved(true); setMsg("Saved. It starts billing on that month."); }
  };
  const cancel = async () => {
    if (await write({ next_rent: null, next_rent_from: null })) { setSaved(false); setPlan({ rent: "", from: nextMonth }); setMsg("Increase cancelled."); }
  };
  const notice = () => sendWhatsApp(tenant?.phone, [
    `Dear ${tenant?.name},`,
    `This is notice that the monthly rent for ${unitName(d, find(d, "units", lease.unit_id))} will change from ${money(lease.rent)} to ${money(plan.rent)}, starting ${monthName(plan.from)}.`,
    "Please contact us if you have any questions.",
    d.workspace_settings?.[0]?.company_name,
  ]);

  return (
    <Modal title={`Rent increase: ${tenant?.name}`} onClose={onClose}>
      <form className="agree-edit" onSubmit={save}>
        <p>Current rent: <b>{money(lease.rent)}</b></p>
        <label>New rent<input type="number" min="1" required value={plan.rent} onChange={(e) => { setPlan({ ...plan, rent: e.target.value }); setSaved(false); }} /></label>
        <label>Starts in<input type="month" required min={nextMonth} value={plan.from} onChange={(e) => { setPlan({ ...plan, from: e.target.value }); setSaved(false); }} /></label>
        <button className="btn">Save increase</button>
        {saved && <button type="button" className="btn" onClick={notice}>Send notice on WhatsApp</button>}
        {saved && <button type="button" className="link" onClick={cancel}>Cancel this increase</button>}
        {msg && <p role="status">{msg}</p>}
      </form>
    </Modal>
  );
}
