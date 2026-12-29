// The checklist printed in the tenancy agreement
export const ITEMS = [
  "All lights functioning", "All sockets working", "Switches intact and working", "No broken windows or fixtures",
  "Toilet cistern working", "House clean", "No wall damage or unauthorized paint", "Water taps and drainage working",
  "Toilet and bathroom clean and functional", "Gate and house keys (returned at move-out)",
];
export const CONDITIONS = ["Good", "Fair", "Damaged"];
// True when the condition got worse. With no move-in record, only damage counts.
export const dropped = (before, now) => (before ? CONDITIONS.indexOf(now) > CONDITIONS.indexOf(before) : now === "Damaged");
export const complete = (items) => ITEMS.every((i) => items[i]?.c);
