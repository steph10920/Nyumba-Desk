// How to pay, from the details saved on the property. Older free-text details still show.
export function payLines(property, house) {
  const { pay_type: type, pay_number: number, pay_account: account, pay_details: old } = property || {};
  if (!number) return old ? [old] : [];
  if (type === "till") return [`Buy Goods till no: ${number}`];
  if (type === "bank") return [`Bank paybill no: ${number}`, `Account no: ${account || "ask your landlord"}`];
  return [`Paybill no: ${number}`, `Account no: ${account || house || "your house number"}`];
}
