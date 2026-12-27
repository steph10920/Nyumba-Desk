// Logo, spinning ring and three feature icons, shown while data loads
const ICONS = [
  "M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z",
  "M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z",
  "M3 6h18v12H3zM3 10h18M7 15h4",
];

export default function Loader({ text = "Getting your properties ready…" }) {
  return (
    <div className="loader" role="status">
      <div className="ring"><img src="./icon.png" alt="" /></div>
      <div className="loader-icons" aria-hidden="true">
        {ICONS.map((d, i) => (
          <svg key={i} style={{ animationDelay: `${i * 0.2}s` }} viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round"><path d={d} /></svg>
        ))}
      </div>
      <p>{text}</p>
    </div>
  );
}
