import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import type { Quote, Settings, Message } from "./types";
const ascii = (s: string) =>
  s.replace(/₹/g, "INR ").replace(/[^\x20-\x7e\n]/g, " ");
export function quotePdf(q: Quote, s: Settings) {
  const doc = new jsPDF();
  doc.setFontSize(18);
  doc.text(ascii(s.shop_name), 14, 20);
  doc.setFontSize(10);
  doc.text(
    ascii(
      `${q.quote_code} | ${new Date().toLocaleDateString("en-IN")}\n${s.address}\nValid for ${s.quote_validity_days} days; subject to stock availability.`,
    ),
    14,
    30,
  );
  autoTable(doc, {
    startY: 50,
    head: [["Item", "Pack", "Qty", "INR/pack", "Total INR"]],
    body: q.lines.map((l) => [
      ascii(
        l.item_name +
          (l.stock_status === "Out of Stock" ? " (Out of Stock)" : ""),
      ),
      ascii(l.pack_size),
      l.packs,
      l.unit_price,
      l.line_total,
    ]),
    foot: [["Grand Total", "", "", "", q.grand_total]],
    styles: { fontSize: 9 },
    headStyles: { fillColor: [146, 64, 14] },
  });
  doc.save(q.quote_code + ".pdf");
}
export function transcriptPdf(messages: Message[]) {
  const doc = new jsPDF();
  let y = 20;
  for (const m of messages) {
    const lines = doc.splitTextToSize(
      ascii(m.role.toUpperCase() + ": " + m.content),
      180,
    ) as string[];
    for (const line of lines) {
      if (y > 280) {
        doc.addPage();
        y = 20;
      }
      doc.text(line, 14, y);
      y += 6;
    }
    y += 8;
  }
  doc.save("quote-chat.pdf");
}
