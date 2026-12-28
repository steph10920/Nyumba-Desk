// Staff without email sign in with a phone number. Behind the scenes it is stored as an address
// that can never receive mail (.invalid is reserved for that).
const DOMAIN = "@phone.invalid";

export function toEmail(typed) {
  const value = String(typed || "").trim();
  if (!/^\+?[\d\s-]{9,}$/.test(value)) return value.toLowerCase();
  let n = value.replace(/\D/g, "");
  if (n.startsWith("0")) n = "254" + n.slice(1);
  else if (n.length === 9) n = "254" + n;
  return n + DOMAIN;
}
export const isPhoneLogin = (email) => String(email || "").endsWith(DOMAIN);
export const showLogin = (email) => (isPhoneLogin(email) ? "+" + email.replace(DOMAIN, "") : email);
