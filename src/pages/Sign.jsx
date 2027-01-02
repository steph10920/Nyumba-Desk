import { useEffect, useState } from "react";
import SignaturePad from "../components/SignaturePad";
import { supabase } from "../supabase";
import Loader from "../components/Loader";
import ReportText from "../components/ReportText";
import AgreementText from "../components/AgreementText";

// The page a tenant opens from their private link
export default function Sign({ token, report }) {
  const [doc, setDoc] = useState();
  const [name, setName] = useState("");
  const [agree, setAgree] = useState(false);
  const [signature, setSignature] = useState("");
  const [witnessSignature, setWitnessSignature] = useState("");
  const [extra, setExtra] = useState({});
  const [msg, setMsg] = useState("");
  const load = () => supabase.rpc(report ? "get_inspection" : "get_agreement", { p_token: token }).then(({ data, error }) => { setDoc(data || null); if (error) setMsg(error.message); });
  useEffect(() => { load(); }, [token]);

  const submit = async (e) => {
    e.preventDefault();
    if (!signature || (!report && !witnessSignature)) return setMsg(report ? "Draw your signature in the box." : "Both the tenant and the witness must sign.");
    const base = { p_token: token, p_name: name, p_signature: signature };
    const { error } = report ? await supabase.rpc("sign_inspection", base) : await supabase.rpc("sign_agreement", {
      ...base, p_id_no: extra.id || "", p_student_reg: extra.reg || "", p_work_place: extra.work || "",
      p_witness_name: extra.witness || "", p_witness_id_no: extra.witnessId || "", p_witness_signature: witnessSignature,
    });
    if (error) return setMsg(error.message);
    setMsg("");
    load();
  };
  const field = (key, label, required) => <label>{label}<input required={required} value={extra[key] || ""} onChange={(e) => setExtra({ ...extra, [key]: e.target.value })} /></label>;

  if (doc === undefined) return <Loader text="Opening your agreement…" />;
  if (!doc) return <p className="signpage">{msg || "This link has expired or is not valid. Ask your landlord for a new one."}</p>;
  return (
    <div className="signpage">
      {report ? <ReportText report={doc} /> : <AgreementText copy={doc.body} signed={doc} />}
      {doc.signed_at ? (
        <button className="btn" onClick={() => window.print()}>Print or save my copy</button>
      ) : (
        <form onSubmit={submit}>
          <label>Your full name<input required value={name} onChange={(e) => setName(e.target.value)} /></label>
          {!report && <>{field("id", "Your ID or passport number", true)}{field("reg", "Student REG (if a student)")}{field("work", "Place of work")}</>}
          <p>Sign with your finger:</p>
          <SignaturePad onChange={setSignature} />
          {!report && <>
            <h3>Witness</h3>
            {field("witness", "Witness full name", true)}{field("witnessId", "Witness ID or passport number", true)}
            <p>Witness signature:</p>
            <SignaturePad onChange={setWitnessSignature} />
          </>}
          <label className="agree"><input type="checkbox" required checked={agree} onChange={(e) => setAgree(e.target.checked)} /> I have read this and agree with it.</label>
          <button className="btn">Sign</button>
          {msg && <p className="err" role="alert">{msg}</p>}
        </form>
      )}
    </div>
  );
}
