// Google Sheet CRM link (see integrations/google-sheets/Code.gs).
// The app sends quote and lead rows to the Sheet, and reads the Products tab
// as the price list. All calls are best-effort: if the Sheet is slow or down,
// the bot keeps working and the error shows in Admin > Settings.
import { productSchema } from "./schemas.js";

const FIELDS = ["item_name", "pack_size", "retail_price", "wholesale_price", "min_wholesale_qty", "stock_status", "aliases"];
const key = (p) => (p.item_name + "|" + p.pack_size).toLowerCase();

/** Text starting with = + - @ would become a Sheet formula; mark it as text. */
export const safeCell = (v) => (typeof v === "string" && /^[=+\-@\t\r]/.test(v) ? "'" + v : v);

/** Validate Sheet rows with the same rules as CSV import. Returns { rows } or { error }. */
export function validateSheetRows(raw) {
  const rows = [];
  const seen = new Set();
  for (const [i, r] of raw.entries()) {
    const parsed = productSchema.safeParse({
      item_name: String(r.item_name ?? "").trim(),
      pack_size: String(r.pack_size ?? "").trim(),
      retail_price: Number(r.retail_price),
      wholesale_price: Number(r.wholesale_price),
      min_wholesale_qty: Number(r.min_wholesale_qty),
      stock_status: String(r.stock_status ?? "").trim(),
      aliases: String(r.aliases ?? "").trim(),
    });
    if (!parsed.success)
      return { error: `Sheet row ${i + 2}: ${parsed.error.issues[0]?.message || "invalid value"}` };
    if (seen.has(key(parsed.data))) return { error: `Sheet row ${i + 2}: duplicate product name and pack size` };
    seen.add(key(parsed.data));
    rows.push(parsed.data);
  }
  return { rows };
}

/** The Sheet is the source of truth: keep ids for matching products, add new ones, drop removed ones. */
export function mergeCatalog(old, rows, nowIso, newId) {
  const byKey = new Map(old.map((p) => [key(p), p]));
  let changed = rows.length !== old.length;
  const next = rows.map((r) => {
    const existing = byKey.get(key(r));
    if (!existing) {
      changed = true;
      return { id: newId(), ...r, created_at: nowIso, updated_at: nowIso };
    }
    const differs = FIELDS.some((f) => String(existing[f] ?? "") !== String(r[f] ?? ""));
    if (differs) changed = true;
    return differs ? { ...existing, ...r, updated_at: nowIso } : existing;
  });
  return { next, changed };
}

export class SheetsClient {
  constructor(config, fetcher = fetch) {
    this.url = config.GOOGLE_SHEETS_WEBHOOK_URL || "";
    this.secret = config.GOOGLE_SHEETS_SECRET || "";
    this.fetch = fetcher;
    this.lastPullAt = 0;
    this.status = { last_sync_at: null, last_sync_result: null, last_error: null };
  }
  configured() {
    return /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(this.url) && this.secret.length >= 16;
  }
  async post(action, payload = {}) {
    const r = await this.fetch(this.url, {
      method: "POST",
      // text/plain avoids a CORS preflight, which Apps Script web apps don't answer.
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ secret: this.secret, action, ...payload }),
      redirect: "follow",
      signal: AbortSignal.timeout(10000),
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok || !data.ok) throw Error("Google Sheet: " + (data.error || "HTTP " + r.status));
    return data;
  }
  async getProducts() {
    const r = await this.fetch(this.url + "?action=products", { redirect: "follow", signal: AbortSignal.timeout(10000) });
    const data = await r.json().catch(() => ({}));
    if (!r.ok || !data.ok || !Array.isArray(data.products)) throw Error("Google Sheet: could not read the Products tab");
    return data.products;
  }
  /** Send without letting a Sheet problem break the chat. */
  async send(action, payload) {
    try {
      await this.post(action, payload);
    } catch (e) {
      this.status.last_error = e.message;
    }
  }
}
