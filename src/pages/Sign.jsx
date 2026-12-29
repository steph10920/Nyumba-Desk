import { useEffect, useRef, useState } from "react";
import { supabase } from "../supabase";
import Loader from "../components/Loader";
import ReportText from "../components/ReportText";
import AgreementText from "../components/AgreementText";

// The page a tenant opens from their private link
export default function Sign({ token, report }) {
  const [doc, setDoc] = useState();
  const [name, setName] = useState("");
  const [agree, setAgree] = useState(false);
  const [drawn, setDrawn] = useState(false);
  const [msg, setMsg] = useState("");
  const pad = useRef(null);
  const drawing = useRef(false);

  const load = () => supabase.rpc(report ? "get_inspection" : "get_agreement", { p_token: token }).then(({ data, error }) => { setDoc(data || null); if (error) setMsg(error.message); });
  useEffect(() => { load(); }, [token]);

  const point = (e) => {
    const c = pad.current, r = c.getBoundingClientRect();
    return [((e.clientX - r.left) * c.width) / r.width, ((e.clientY - r.top) * c.height) / r.height];
  };
  const down = (e) => {
    drawing.current = true;
    e.target.setPointerCapture(e.pointerId);
    const g = pad.current.getContext("2d");
    g.lineWidth = 3; g.lineCap = "round"; g.strokeStyle = "#10272b";
    g.beginPath(); g.moveTo(...point(e));
  };
  const move = (e) => {
    if (!drawing.current) return;
    const g = pad.current.getContext("2d");
    g.lineTo(...point(e)); g.stroke();
    setDrawn(true);
  };
  const clear = () => { pad.current.getContext("2d").clearRect(0, 0, pad.current.width, pad.current.height); setDrawn(false); };
  const submit = async (e) => {
    e.preventDefault();
    if (!drawn) return setMsg("Draw your signature in the box.");
    const { error } = await supabase.rpc(report ? "sign_inspection" : "sign_agreement", { p_token: token, p_name: name, p_signature: pad.current.toDataURL("image/png") });
    if (error) return setMsg(error.message);
    setMsg("");
    load();
  };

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
          <p>Sign with your finger:</p>
          <canvas ref={pad} width={600} height={220} className="pad" onPointerDown={down} onPointerMove={move} onPointerUp={() => { drawing.current = false; }} />
          <button type="button" className="link" onClick={clear}>Clear signature</button>
          <label className="agree"><input type="checkbox" required checked={agree} onChange={(e) => setAgree(e.target.checked)} /> I have read this and agree with it.</label>
          <button className="btn">Sign</button>
          {msg && <p className="err" role="alert">{msg}</p>}
        </form>
      )}
    </div>
  );
}
