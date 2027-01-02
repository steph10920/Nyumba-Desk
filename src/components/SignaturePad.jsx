import { useRef } from "react";

// A box to sign in with a finger or mouse; onChange gets the PNG, or "" when cleared
export default function SignaturePad({ onChange }) {
  const pad = useRef(null);
  const drawing = useRef(false);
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
  };
  const up = () => { if (drawing.current) onChange(pad.current.toDataURL("image/png")); drawing.current = false; };
  const clear = () => { pad.current.getContext("2d").clearRect(0, 0, pad.current.width, pad.current.height); onChange(""); };
  return (
    <>
      <canvas ref={pad} width={600} height={220} className="pad" onPointerDown={down} onPointerMove={move} onPointerUp={up} />
      <button type="button" className="link" onClick={clear}>Clear signature</button>
    </>
  );
}
