import { useEffect, useState } from "react";
import { supabase } from "../supabase";
import { DEFAULT_TEXT } from "../agreementText";

const FIELDS = [["landlord_name", "Landlord name"], ["id_no", "ID or passport number"], ["phone", "Phone"], ["location", "Location"]];

// Names that fill into every agreement. The wording itself is edited on each property.
export default function LandlordDetails({ me }) {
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
    setMsg(error ? error.message : "Saved.");
  };
  return (
    <form className="set-body" onSubmit={save}>
      {form && FIELDS.map(([k, label]) => <label key={k}>{label}<input required value={form[k] || ""} onChange={(e) => setForm({ ...form, [k]: e.target.value })} /></label>)}
      {form && <button className="btn">Save</button>}
      {msg && <p role="status">{msg}</p>}
    </form>
  );
}
