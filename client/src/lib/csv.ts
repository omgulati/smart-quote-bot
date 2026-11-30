import Papa from "papaparse";
import type { Product } from "./types";
export const columns = [
  "item_name",
  "pack_size",
  "retail_price",
  "wholesale_price",
  "min_wholesale_qty",
  "stock_status",
  "aliases",
];
export function csvExport(rows: object[]) {
  return Papa.unparse(rows, { escapeFormulae: true });
}
export function parseCsv(input: string) {
  const parsed = Papa.parse<Record<string, string>>(
    input.replace(/^\uFEFF/, ""),
    {
      header: true,
      skipEmptyLines: "greedy",
      transformHeader: (h) => h.trim().toLowerCase(),
    },
  );
  const errors = parsed.errors.map((e) => e.message);
  const required = columns.slice(0, 6);
  for (const c of required)
    if (!parsed.meta.fields?.includes(c)) errors.push("Missing column: " + c);
  if (parsed.data.length > 1000) errors.push("Maximum 1,000 rows.");
  const seen = new Set<string>();
  const rows = parsed.data.map((r, i) => {
    const row: Record<string, unknown> = {};
    for (const c of columns) {
      const v = (r[c] || "").trim();
      if (["retail_price", "wholesale_price", "min_wholesale_qty"].includes(c))
        row[c] = v ? Number(v.replace(/₹|Rs\.?|,/gi, "")) : NaN;
      else row[c] = v;
    }
    row.stock_status = /^(in stock|yes|true|1)$/i.test(String(row.stock_status))
      ? "In Stock"
      : /^(out of stock|no|false|0)$/i.test(String(row.stock_status))
        ? "Out of Stock"
        : row.stock_status;
    const fail = (s: string) => errors.push(`Row ${i + 2}: ${s}`);
    for (const c of ["item_name", "pack_size"])
      if (!row[c]) fail(c + " is required");
    for (const c of ["item_name", "pack_size", "aliases"])
      if (/^[-=+@\t\r]/.test(r[c] || "")) fail("Formula-like text rejected");
    for (const c of ["retail_price", "wholesale_price"]) {
      const n = Number(row[c]);
      if (
        !Number.isFinite(n) ||
        n < 0 ||
        n > 1000000 ||
        Math.abs(n * 100 - Math.round(n * 100)) > 1e-7
      )
        fail("Invalid " + c);
    }
    if (Number(row.wholesale_price) > Number(row.retail_price))
      fail("Wholesale exceeds retail");
    if (
      !Number.isInteger(row.min_wholesale_qty) ||
      Number(row.min_wholesale_qty) < 1 ||
      Number(row.min_wholesale_qty) > 100000
    )
      fail("Invalid wholesale quantity");
    if (!["In Stock", "Out of Stock"].includes(String(row.stock_status)))
      fail("Invalid stock status");
    if (
      String(row.item_name).length > 120 ||
      String(row.pack_size).length > 60 ||
      String(row.aliases).length > 300
    )
      fail("Text field is too long");
    const key = (row.item_name + "|" + row.pack_size).toLowerCase();
    if (seen.has(key)) fail("Duplicate product");
    seen.add(key);
    return row as Omit<Product, "id">;
  });
  return { rows, errors };
}
