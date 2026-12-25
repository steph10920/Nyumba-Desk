const initials = (name = "") => name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() || "").join("") || "?";
const hue = (name = "") => { let h = 0; for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };

// A round badge with the person's initials, in a colour chosen from their name
export default function Avatar({ name }) {
  return <span className="avatar" style={{ "--h": hue(name) }}>{initials(name)}</span>;
}