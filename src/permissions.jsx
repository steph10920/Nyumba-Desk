import { createContext, useContext } from "react";

export const ROLES = [
  { value: "admin", label: "Admin", desc: "Full access, including adding users and changing access levels." },
  { value: "manager", label: "Property manager", desc: "Manages properties, tenants, leases, bills and payments. Can't clear debts as losses or manage users." },
  { value: "accountant", label: "Accountant", desc: "Records payments, bills and write-offs. Can view properties, tenants and leases but not change them." },
  { value: "caretaker", label: "Caretaker", desc: "Views properties, units and tenants and manages maintenance requests. Can't see payments or bills." },
];
export const roleLabel = (r) => ROLES.find((x) => x.value === r)?.label || r;

// Pages each role can open (this controls the menu; the database enforces the same rules)
const PAGES = {
  admin: ["dashboard", "properties", "tenants", "agreements", "leases", "bills", "payments", "invoices", "summary", "deposits", "expenses", "reminders", "mpesa", "maintenance", "messages", "users", "settings"],
  manager: ["dashboard", "properties", "tenants", "agreements", "leases", "bills", "payments", "invoices", "summary", "deposits", "expenses", "reminders", "mpesa", "maintenance", "messages"],
  accountant: ["dashboard", "properties", "tenants", "leases", "bills", "payments", "invoices", "summary", "deposits", "expenses", "reminders", "mpesa", "maintenance"],
  caretaker: ["properties", "tenants", "maintenance"],
};
// Tables each role can add to, edit and delete from
const WRITE = {
  admin: ["properties", "units", "tenants", "leases", "payments", "charges", "write_offs", "maintenance", "invites", "expenses"],
  manager: ["properties", "units", "tenants", "leases", "payments", "charges", "maintenance", "expenses"],
  accountant: ["payments", "charges", "write_offs", "expenses"],
  caretaker: ["maintenance"],
};
export const pagesFor = (role) => PAGES[role] || [];

const Ctx = createContext({ role: null, canWrite: () => false });
export const PermProvider = ({ role, children }) => (
  <Ctx.Provider value={{ role, canWrite: (table) => (WRITE[role] || []).includes(table),
    // Caretakers can add tenants and assign houses, but not edit or delete them
    canAdd: (table) => (WRITE[role] || []).includes(table) || (role === "caretaker" && ["tenants", "leases"].includes(table)) }}>{children}</Ctx.Provider>
);
export const usePerms = () => useContext(Ctx);
