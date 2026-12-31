import { useState } from "react";

export default function ThemeSwitch() {
  const [choice, setChoice] = useState(() => localStorage.getItem("theme") || "light");
  const pick = (value) => {
    localStorage.setItem("theme", value);
    window.applyTheme();
    setChoice(value);
  };
  return (
    <div className="themes" role="group" aria-label="Theme">
      {[["light", "Light"], ["dark", "Dark"], ["auto", "Auto"]].map(([value, label]) => (
        <button key={value} type="button" aria-pressed={choice === value} onClick={() => pick(value)}>{label}</button>
      ))}
    </div>
  );
}
