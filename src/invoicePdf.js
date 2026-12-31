// Draws the invoice as a one page PDF, then shares it from the phone or downloads it in a browser
import { Capacitor, registerPlugin } from "@capacitor/core";
import { waNumber } from "./utils";

const WhatsAppFile = registerPlugin("WhatsAppFile");

export async function sendPdf(inv, phone) {
  const { jsPDF } = await import("jspdf");
  // A5 landscape (half of A4). The page only grows if there are many lines.
  const height = Math.max(148, 122 + 7 * (inv.items.length + inv.after.length));
  const pdf = new jsPDF({ unit: "mm", format: [210, height], orientation: "landscape" });
  const green = [11, 107, 47];
  const text = (t, x, y, { size = 10, bold, colour = [30, 30, 30], align } = {}) => {
    pdf.setFont("helvetica", bold ? "bold" : "normal");
    pdf.setFontSize(size);
    pdf.setTextColor(...colour);
    pdf.text(String(t), x, y, { align });
  };
  const block = (title, lines, x, y) => {
    text(title, x, y, { bold: true, colour: green });
    lines.forEach((l, i) => text(pdf.splitTextToSize(String(l), 85)[0], x, y + 6 + i * 5));
  };

  text((inv.title || "Rent invoice").toUpperCase(), 15, 18, { size: 22, bold: true, colour: green });
  (inv.meta || [["Invoice no", inv.number], ["Issued", inv.issued], ["Due date", inv.due]]).forEach(([k, v], i) => {
    text(k, 140, 12 + i * 6, { bold: true });
    text(v, 195, 12 + i * 6, { align: "right" });
  });
  block("TENANT", inv.to, 15, 34);
  block("FROM", inv.from, 110, 34);
  if (inv.pay.length) block("PAYMENT DETAILS", inv.pay, 15, 62);
  text(inv.totalLabel.toUpperCase(), 160, 60, { bold: true, align: "center" });
  pdf.setDrawColor(...green).rect(125, 63, 70, 15);
  text(inv.total, 160, 73, { size: 18, bold: true, colour: green, align: "center" });

  let y = 90;
  const bar = (label, value) => {
    pdf.setFillColor(...green).rect(15, y - 6, 180, 9, "F");
    text(label, 19, y, { bold: true, colour: [255, 255, 255] });
    text(value, 191, y, { bold: true, colour: [255, 255, 255], align: "right" });
    y += 8;
  };
  bar("DESCRIPTION", "AMOUNT");
  [...inv.items, ...inv.after].forEach(([label, amount]) => {
    text(label, 19, y);
    text(amount, 191, y, { align: "right" });
    pdf.setDrawColor(225).line(15, y + 2.5, 195, y + 2.5);
    y += 7;
  });
  y += 3;
  bar(inv.totalLabel.toUpperCase(), inv.total);
  pdf.setFontSize(9);
  pdf.splitTextToSize(inv.note, 180).forEach((line, i) => text(line, 15, y + 8 + i * 4, { size: 9 }));

  const name = `${inv.number}.pdf`;
  if (!Capacitor.isNativePlatform()) {
    // Offer the browser's share screen (WhatsApp, email) where it can take files, otherwise download
    const file = new File([pdf.output("blob")], name, { type: "application/pdf" });
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ title: name, files: [file] }); return true; }
      catch (e) { if (e.name === "AbortError") return false; }
    }
    pdf.save(name);
    return true;
  }
  const [{ Filesystem, Directory }, { Share }] = await Promise.all([import("@capacitor/filesystem"), import("@capacitor/share")]);
  const { uri } = await Filesystem.writeFile({ path: name, data: pdf.output("datauristring").split(",")[1], directory: Directory.Cache });
  // Go straight to the tenant's chat; without a number or WhatsApp, use the share screen
  const number = waNumber(phone);
  if (number) {
    try { await WhatsAppFile.send({ phone: number, uri }); return true; } catch { /* share screen below */ }
  }
  // false when the share screen is closed without choosing an app
  return Share.share({ title: name, files: [uri] }).then(() => true, () => false);
}
