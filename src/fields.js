// Unit types. The value is the number of bedrooms, so existing units keep working: -1 is a single room, 0 is a bedsitter, -2 is a shop, 1 is one bedroom, and so on.
export const UNIT_TYPES = [
  { value: "-1", label: "Single room" },
  { value: "0", label: "Bedsitter" },
  { value: "1", label: "One bedroom" },
  { value: "2", label: "Two bedroom" },
  { value: "3", label: "Three bedroom" },
  { value: "4", label: "Four bedroom" },
  { value: "-2", label: "Shop" },
];
export const unitTypeLabel = (n) => UNIT_TYPES.find((t) => t.value === String(n))?.label || "–";

export const PROPERTY_TYPES = ["Apartment block", "House", "Commercial", "Other"];
export const METHODS = ["M-Pesa", "Bank", "Cash"];
export const STATUSES = ["open", "in progress", "done"];

// [key, label, type, options, required]
export const PROPERTY_FIELDS = [["name", "Name", "text", [], true], ["address", "Address"], ["pay_type", "Tenants pay by", "select", [{ value: "paybill", label: "Paybill" }, { value: "till", label: "Buy Goods (till)" }, { value: "bank", label: "Bank paybill" }], true], ["pay_number", "Paybill or till number", "text", [], true], ["pay_account", "Account number (blank for Buy Goods, or to use the house number)"], ["type", "Type", "select", PROPERTY_TYPES], ["service_fee_pct", "Agency fee (%)", "number"], ["garbage_fee", "Monthly garbage fee", "number"], ["water_rate", "Water rate per unit", "number"]];
export const UNIT_FIELDS = [["name", "Unit name", "text", [], true], ["bedrooms", "Unit type", "select", UNIT_TYPES, true], ["rent", "Rent", "number", [], true], ["pay_code", "Pay code (M-Pesa account number)"]];
export const TENANT_FIELDS = [["name", "Full name", "text", [], true], ["phone", "WhatsApp phone number", "text", [], true], ["email", "Email", "email"]];

export const PAY_TYPES = [{ value: "rent", label: "Rent" }, { value: "water", label: "Water" }, { value: "garbage", label: "Garbage" }, { value: "other", label: "Other" }];
export const BILL_TYPES = PAY_TYPES.filter((t) => t.value !== "rent");
export const typeLabel = (v) => PAY_TYPES.find((t) => t.value === v)?.label || v;