export function Mark({ size = 36 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
      <rect width="40" height="40" rx="10" fill="#1f51ff" />
      <path d="M10 19 20 10l10 9v11H10z" fill="none" stroke="#f3eee2" strokeWidth="2.2" strokeLinejoin="round" />
      <path d="M17 30v-7h6v7" fill="none" stroke="#f3eee2" strokeWidth="2.2" strokeLinejoin="round" />
    </svg>
  );
}

export default function Brand() {
  return (
    <div className="brand">
      <Mark size={34} />
      <span className="brand-name">Property Management Kenya</span>
    </div>
  );
}
