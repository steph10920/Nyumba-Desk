import { useCallback, useEffect, useState } from "react";
import { supabase } from "../supabase";
import { ask } from "../popups";
import { Modal } from "./ui";

// ID copies are left out on purpose, to hold less personal data
const KINDS = ["Agreement", "Other"];
const files = () => supabase.storage.from("tenant-docs");

export default function Documents({ tenant, onClose }) {
  const [folder, setFolder] = useState("");
  const [list, setList] = useState([]);
  const [kind, setKind] = useState(KINDS[0]);
  const [msg, setMsg] = useState("");

  const load = useCallback(async () => {
    const owner = await supabase.rpc("my_owner");
    if (owner.error) return setMsg(owner.error.message);
    const path = `${owner.data}/${tenant.id}`;
    const { data, error } = await files().list(path);
    if (error) return setMsg(error.message);
    setFolder(path); setList(data);
  }, [tenant.id]);
  useEffect(() => { load(); }, [load]);

  const upload = async (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 10485760) return setMsg("Choose a file smaller than 10 MB.");
    setMsg("Uploading…");
    const ext = file.name.split(".").pop().toLowerCase().replace(/[^a-z0-9]/g, "");
    const { error } = await files().upload(`${folder}/${kind}-${Date.now()}.${ext}`, file, { contentType: file.type });
    setMsg(error ? error.message : "Saved.");
    load();
  };
  const view = async (name) => {
    const { data, error } = await files().createSignedUrl(`${folder}/${name}`, 120);
    if (error) setMsg(error.message); else window.open(data.signedUrl, "_blank");
  };
  const remove = async (name) => {
    if (!(await ask("Delete this document?", { title: "Delete", ok: "Delete", danger: true }))) return;
    const { error } = await files().remove([`${folder}/${name}`]);
    if (error) setMsg(error.message);
    load();
  };

  return (
    <Modal title={`Documents: ${tenant.name}`} onClose={onClose}>
      {list.map((f) => (
        <p className="row" key={f.name}>
          <span>{f.name.split("-")[0]} · {new Date(f.created_at).toLocaleDateString()}</span>
          <span><button type="button" className="link" onClick={() => view(f.name)}>View</button> <button type="button" className="link" onClick={() => remove(f.name)}>Delete</button></span>
        </p>
      ))}
      {!list.length && <p>No documents yet.</p>}
      <label>Type<select value={kind} onChange={(e) => setKind(e.target.value)}>{KINDS.map((k) => <option key={k}>{k}</option>)}</select></label>
      <label className="btn">Upload photo or PDF<input type="file" accept="image/*,application/pdf" hidden disabled={!folder} onChange={upload} /></label>
      <p className="sub">Please do not upload ID or passport copies.</p>
      {msg && <p role="status">{msg}</p>}
    </Modal>
  );
}
