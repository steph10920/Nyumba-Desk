// Picks the code, amount and date out of an M-Pesa or bank message. Dates are day/month/year.
export function parseMessage(text) {
  const code = (text.toUpperCase().match(/\b(?=[A-Z0-9]*[A-Z])(?=[A-Z0-9]*\d)[A-Z0-9]{10}\b/) || [""])[0];
  // The first amount that is not a balance, fee or limit
  let amount = "";
  for (const m of text.matchAll(/(?:ksh|kes)\.?\s*([\d,]+(?:\.\d{1,2})?)/gi)) {
    const before = text.slice(Math.max(0, m.index - 30), m.index);
    if (/(balance|cost|charge|fee|within the day)[^.\d]*$/i.test(before)) continue;
    amount = Number(m[1].replace(/,/g, ""));
    break;
  }
  let date = "";
  const d = text.match(/\b(\d{1,2})[/-](\d{1,2})[/-](\d{4}|\d{2})\b/);
  const iso = text.match(/\b(20\d\d)-(\d\d)-(\d\d)\b/);
  const pad = (n) => String(n).padStart(2, "0");
  if (iso) date = iso[0];
  else if (d && +d[2] <= 12 && +d[1] <= 31) date = `${d[3].length === 2 ? "20" : ""}${d[3]}-${pad(d[2])}-${pad(d[1])}`;
  return { code, amount, date };
}
