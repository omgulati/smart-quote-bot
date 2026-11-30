export const fallback = "Let me check with the shop owner and get back to you.";
const localFallback = {
  en: fallback,
  hinglish: "Main shop owner se check karke aapko batata hoon.",
  hi: "मैं दुकान के मालिक से पूछकर आपको बताता हूँ।",
};
export const fallbackFor = (lang) => localFallback[lang] || fallback;
export const money = (n) =>
  new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(n);
export const escapeMd = (s) =>
  String(s)
    .replace(/[\\|*_`\[\]<>]/g, (c) =>
      c === "<" ? "&lt;" : c === ">" ? "&gt;" : "\\" + c,
    )
    .replace(/[\r\n]/g, " ");
export function renderQuote(q, intent, policy = "") {
  let out = [];
  if (intent.intent === "greeting")
    out.push(
      "Namaste! I can help with prices, quotes, stock and shop policies.",
    );
  if (intent.intent === "negotiation") {
    const lang = intent.language;
    const say = (en, hinglish, hi) => lang === "hi" ? hi : lang === "hinglish" ? hinglish : en;
    const lines = q.lines.filter(l => l.stock_status === "In Stock");
    const total = money(q.grand_total);
    const complete = lines.length && lines.length === q.lines.length && !q.unmatched.length && !q.choices.length && !q.cards.length;
    out.push(say("Our catalog prices are fixed; eligible wholesale rates apply.", "Hamare catalog rates fixed hain; eligible quantity par wholesale rate milta hai.", "हमारी सूची की कीमतें निश्चित हैं; पात्र मात्रा पर थोक दर लागू होती है।"));
    if (complete) {
      const wholesale = lines.every(l => l.notes.includes("Wholesale rate applied."));
      if (wholesale) out.push(say("Wholesale pricing is already applied.", "Aapko already wholesale rate mil raha hai.", "आपको पहले से थोक दर मिल रही है।"));
      out.push(say(`Current catalog total: ₹${total}.`, `Current catalog ke hisaab se total ₹${total} hai.`, `वर्तमान सूची के अनुसार कुल ₹${total} है।`));
    } else if (!q.lines.length && !q.cards.length && !q.choices.length) {
      out.push(say("Which product and quantity would you like a price for?", "Aap kis product aur kitni quantity ke liye discount chahte hain?", "आप किस उत्पाद और कितनी मात्रा के लिए छूट चाहते हैं?"));
    }
  }
  if (q.choices.length)
    out.push(
      "Which size would you like?\n" +
        q.choices
          .map(
            (p) =>
              `- ${escapeMd(p.item_name)} · ${escapeMd(p.pack_size)} · ₹${money(p.retail_price)}/pack, wholesale ₹${money(p.wholesale_price)} from ${p.min_wholesale_qty} packs · ${p.stock_status}`,
          )
          .join("\n"),
    );
  for (const p of q.cards)
    out.push(
      `**${escapeMd(p.item_name)}**: ${p.stock_status}. ₹${money(p.retail_price)}/pack; wholesale ₹${money(p.wholesale_price)} from ${p.min_wholesale_qty} packs.\n\nHow many packs do you need?`,
    );
  if (q.lines.length) {
    out.push(
      "| Item | Pack Size | Qty (packs) | Unit Price (₹) | Line Total (₹) |\n|---|---|---:|---:|---:|\n" +
        q.lines
          .map(
            (l) =>
              `| ${escapeMd(l.item_name)}${l.stock_status === "Out of Stock" ? " (Out of Stock)" : ""} | ${escapeMd(l.pack_size)} | ${l.packs} | ${money(l.unit_price)} | ${money(l.line_total)} |`,
          )
          .join("\n"),
    );
    out.push(
      q.lines.flatMap((l) => l.notes.map((n) => "- " + escapeMd(n))).join("\n"),
    );
  }
  // Items not in the catalog never get a price. On their own, the whole reply is
  // exactly the owner fallback; next to priced items, each gets its own line.
  if (q.unmatched.length && out.length)
    out.push(
      q.unmatched
        .map((t) => `- **${escapeMd(t)}**: ${fallbackFor(intent.language)}`)
        .join("\n"),
    );
  if (policy) out.push(policy);
  if (q.lines.length) out.push(`**Grand Total: ₹${money(q.grand_total)}**`);
  return out.join("\n\n") || fallbackFor(intent.language);
}