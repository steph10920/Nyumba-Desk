import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Capacitor } from "@capacitor/core";
import { Directory, Filesystem } from "@capacitor/filesystem";
import { TextRecognition } from "@capacitor-mlkit/text-recognition";

// Only the part of the camera view inside the guide box is read
const BOX = { left: 0.1, top: 0.4, width: 0.8, height: 0.2 };
const MATCHES = 3; // the same number this many times in a row is accepted

async function readFrame(video, flipped) {
  const sw = video.videoWidth * BOX.width, sh = video.videoHeight * BOX.height;
  const c = document.createElement("canvas");
  c.width = 1000; c.height = Math.round((1000 * sh) / sw);
  const g = c.getContext("2d");
  if (flipped) { g.translate(c.width, c.height); g.rotate(Math.PI); }
  g.drawImage(video, video.videoWidth * BOX.left, video.videoHeight * BOX.top, sw, sh, 0, 0, c.width, c.height);
  const file = { path: "frame.jpg", directory: Directory.Cache };
  const { uri } = await Filesystem.writeFile({ ...file, data: c.toDataURL("image/jpeg", 0.9).split(",")[1] });
  try {
    return (await TextRecognition.processImage({ path: uri })).blocks;
  } finally {
    Filesystem.deleteFile(file).catch(() => {});
  }
}

// Decides which way up the digits are. Counters start with zeros, carry m³ and do not go backwards.
export function pick(upright, flipped, previous) {
  const rate = (blocks) => {
    const n = candidates(blocks, previous)[0];
    if (n === undefined) return { n, score: -1 };
    const text = blocks.flatMap((b) => b.lines).map((l) => l.text).join(" ");
    let score = /(^|[^0-9])0 ?[0-9Oo] ?[0-9Oo]/.test(text) ? 2 : 0;
    if (/m ?[3³]/i.test(text)) score += 2;
    if (previous !== "" && previous != null && n >= Number(previous) && n - Number(previous) < 500) score += 3;
    return { n, score };
  };
  const a = rate(upright), b = rate(flipped);
  const best = b.score > a.score ? b : a;
  // Two different readings that look equally likely must be confirmed by a person
  return { n: best.n, unsure: a.score === b.score && a.n !== b.n && a.n !== undefined && b.n !== undefined };
}

function Scanner({ previous, onDone, onClose }) {
  const video = useRef(null);
  const track = useRef(null);
  const [seen, setSeen] = useState(null);
  const [hits, setHits] = useState(0);
  const [torch, setTorch] = useState(false);
  const [error, setError] = useState("");
  const done = useRef(onDone);
  done.current = onDone;

  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && close.current();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    let alive = true, stream, timer, last = null, count = 0;
    const loop = async () => {
      try {
        const v = video.current;
        const { n, unsure } = v?.videoWidth ? pick(await readFrame(v, false), await readFrame(v, true), previous) : {};
        if (!alive) return;
        if (n !== undefined) {
          count = n === last ? count + 1 : 1;
          last = n;
          setSeen(n);
          setHits(unsure ? 0 : Math.min(count, MATCHES));
          // A reading below the last one is suspicious, so it needs a tap
          const lower = previous !== "" && previous != null && n < Number(previous);
          if (count >= MATCHES && !lower && !unsure) {
            navigator.vibrate?.(120);
            return done.current(n);
          }
        }
      } catch { /* a bad frame: try the next one */ }
      if (alive) timer = setTimeout(loop, 350);
    };
    navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1920 } }, audio: false })
      .then((s) => {
        if (!alive) return s.getTracks().forEach((t) => t.stop());
        stream = s;
        track.current = s.getVideoTracks()[0];
        video.current.srcObject = s;
        loop();
      })
      .catch(() => setError("Allow camera access in your phone's settings, or type the reading."));
    return () => { alive = false; clearTimeout(timer); stream?.getTracks().forEach((t) => t.stop()); };
  }, [previous]);

  const light = () => track.current?.applyConstraints({ advanced: [{ torch: !torch }] }).then(() => setTorch(!torch)).catch(() => {});

  return createPortal(
    <div className="scanner" role="dialog" aria-label="Scan water meter">
      <p>{error || "Hold the black digits inside the box"}</p>
      <div className="view">
        <video ref={video} autoPlay playsInline muted />
        <div className="guide-box"><i /></div>
      </div>
      <div className="dots" aria-label={`${hits} of ${MATCHES} matching reads`}>
        {Array.from({ length: MATCHES }, (_, i) => <span key={i} className={i < hits ? "on" : ""} />)}
      </div>
      {seen !== null && <button type="button" className="btn" onClick={() => onDone(seen)}>Use {seen}</button>}
      <div className="scan-actions">
        <button type="button" className="btn small" onClick={light}>{torch ? "Light off" : "Light on"}</button>
        <button type="button" className="btn small" onClick={onClose}>Close</button>
      </div>
    </div>,
    document.body,
  );
}

// Numbers that could be the reading. Meter counters usually start with zeros, so those come first.
export function candidates(blocks, previous) {
  const last = previous === "" || previous == null ? null : Number(previous);
  const found = [];
  for (const line of blocks.flatMap((block) => block.lines)) {
    // Standards, ratings and the year stamped on the rim are never the reading
    const text = line.text.replace(/ISO\s*\d+|[QP]n\s*:?\s*[\d.]+|[\d.]+\s*bar|\b20\d\d[ ./-]+\d\d\b/gi, " ");
    for (const raw of text.match(/[0-9Oo](?: ?[0-9Oo])*/g) || []) {
      let t = raw.replace(/ /g, "").replace(/o/gi, "0");
      if (!/\d/.test(raw) && t.length < 4) continue;
      if (t.length < 3 || t.length > 8) continue;
      // Five or more digits starting 000 has usually caught the red fraction digit too
      if (t.length >= 5 && t.startsWith("000")) t = t.slice(0, -1);
      found.push({ n: Number(t), zero: t.startsWith("0") });
    }
  }
  const rank = (c) => (c.zero ? 0 : 1e9) + (last === null ? 0 : c.n >= last ? Math.min(c.n - last, 1e8) : 5e8);
  return [...new Set(found.sort((a, b) => rank(a) - rank(b)).map((c) => c.n))].slice(0, 4);
}

export default function MeterScan({ previous, onReading }) {
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState("");
  // Text recognition runs on the phone. No photo is taken or kept.
  if (!Capacitor.isNativePlatform()) return null;
  const done = (n) => {
    setOpen(false);
    onReading(n);
    setMsg(`Scanned ${n}. Check it against the meter before saving.`);
  };
  return (
    <div className="scan">
      <button type="button" className="btn small" onClick={() => { setMsg(""); setOpen(true); }}>
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <path d="M3 8V5a2 2 0 0 1 2-2h3M16 3h3a2 2 0 0 1 2 2v3M21 16v3a2 2 0 0 1-2 2h-3M8 21H5a2 2 0 0 1-2-2v-3M7 9v6M10.5 9v6M13.5 9v6M17 9v6" />
        </svg>
        Scan meter
      </button>
      {msg && <p className="notice" role="status">{msg}</p>}
      {open && <Scanner previous={previous} onDone={done} onClose={() => setOpen(false)} />}
    </div>
  );
}
