import { useEffect, useState } from "react";
import { supabase } from "../supabase";
import { DEFAULT_TEXT } from "../agreementText";

const FIELDS = [["landlord_name", "Landlord name"], ["id_no", "ID/Passport number"], ["phone", "Phone"], ["location", "Property location"]];

export default function AgreementSettings({ me }) {
  const [form, setForm] = useState(null);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    supabase.from("agreement_templates").select("*").eq("owner_id", me.owner_id).maybeSingle().then(({ data, error }) => {
      if (error) return setMsg(error.message);
      setForm(data || { landlord_name: "", id_no: "", phone: "", location: "", body: DEFAULT_TEXT });
    });
  }, [me.owner_id]);

  const save = async (e) => {
    e.preventDefault();
    const { error } = await supabase.from("agreement_templates").upsert({ ...form, owner_id: me.owner_id });
    setMsg(error ? error.message : "Saved. New agreements will use this.");
  };
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  return (
    <form onSubmit={save}>
      <h2>Tenancy agreement</h2>
      {form && (
        <>
          <div className="add">
            {FIELDS.map(([k, l]) => <label key={k}>{l}<input required value={form[k]} onChange={set(k)} /></label>)}
          </div>
          <p>Edit, remove or add clauses. Start a heading with #. These fill in automatically: {"{house_no} {location} {start_date} {rent} {deposit} {garbage_fee} {water_rate}"}</p>
          <textarea required rows={20} style={{ width: "100%" }} value={form.body} onChange={set("body")} />
          <button className="btn">Save agreement</button>
        </>
      )}
      {msg && <p role="status">{msg}</p>}
    </form>
  );
}
