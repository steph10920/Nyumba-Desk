// Opens WhatsApp with the message ready; the person taps send
export function sendWhatsApp(phone, lines) {
  let n = String(phone || "").replace(/\D/g, "");
  if (n.startsWith("0")) n = "254" + n.slice(1);
  window.open(`https://wa.me/${n}?text=${encodeURIComponent(lines.filter(Boolean).join("\n"))}`, "_blank");
}
