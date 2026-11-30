export function quoteEngine(intent, catalog) {
  const lines = [],
    unmatched = [],
    choices = [],
    cards = [];
  for (const item of intent.items) {
    const ids = item.product_id ? [item.product_id] : item.candidate_ids;
    const found = catalog.filter((p) => ids.includes(p.id));
    if (!found.length) {
      unmatched.push(item.requested_text);
      continue;
    }
    if (found.length > 1) {
      choices.push(...found);
      continue;
    }
    const p = found[0];
    if (item.quantity === null || intent.intent === "stock_check") {
      cards.push(p);
      continue;
    }
    const qty = Math.max(1, Math.min(100000, Math.round(item.quantity)));
    const perPack = Number(p.pack_size.match(/\d+/)?.[0] || 1);
    const packs = item.unit === "pieces" ? Math.ceil(qty / perPack) : qty;
    const wholesale = packs >= p.min_wholesale_qty;
    const rate = Math.round(
      (wholesale ? p.wholesale_price : p.retail_price) * 100,
    );
    const inStock = p.stock_status === "In Stock";
    const notes = [];
    if (item.unit === "pieces")
      notes.push(
        `${qty} pieces = ${packs} packs of ${perPack}${qty % perPack ? " (rounded up)" : ""}.`,
      );
    if (!inStock) {
      notes.push("Out of Stock: excluded from the Grand Total.");
      const words = p.item_name
        .toLowerCase()
        .split(/[^a-z]+/)
        .filter((w) => w.length > 3);
      const alternatives = catalog
        .filter(
          (other) =>
            other.id !== p.id &&
            other.stock_status === "In Stock" &&
            words.some((w) => other.item_name.toLowerCase().includes(w)),
        )
        .slice(0, 2);
      if (alternatives.length)
        notes.push(
          "Other in-stock options (confirm suitability): " +
            alternatives.map((p) => p.item_name).join(", ") +
            ".",
        );
    } else
      notes.push(
        wholesale ? "Wholesale rate applied." : "Retail rate applied.",
      );
    if (
      inStock &&
      !wholesale &&
      Math.round(p.wholesale_price * 100) * p.min_wholesale_qty <=
        1.5 * rate * packs
    )
      notes.push(
        `Buy ${p.min_wholesale_qty - packs} more packs (${p.min_wholesale_qty} total) to get the wholesale rate of ₹${p.wholesale_price}/pack.`,
      );
    lines.push({
      product_id: p.id,
      item_name: p.item_name,
      pack_size: p.pack_size,
      packs,
      unit_price: rate / 100,
      line_total: inStock ? (rate * packs) / 100 : 0,
      total_paise: inStock ? rate * packs : 0,
      stock_status: p.stock_status,
      notes,
    });
  }
  return {
    lines,
    unmatched,
    choices,
    cards,
    grand_total: lines.reduce((s, l) => s + l.total_paise, 0) / 100,
  };
}
