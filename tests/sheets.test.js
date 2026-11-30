import { it, expect, vi, beforeEach, afterEach } from "vitest";
import request from "supertest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createApp } from "../server/app.js";
import { products as seedProducts } from "../server/lib/seed.js";
import { validateSheetRows, mergeCatalog, safeCell, SheetsClient } from "../server/lib/sheets.js";

const origin = "http://localhost:5173";
const cfg = {
  TOKEN_SECRET: "a".repeat(48), IP_HASH_SALT: "b".repeat(48), PORT: 3001, NODE_ENV: "test",
  ALLOWED_ORIGIN: origin, TRUST_PROXY: "false", ALLOW_REGISTRATION: "true",
  WIDGET_ALLOWED_ORIGINS: [], LLM_PROVIDER: "", EMBEDDING_PROVIDER: "",
};
const plain = (p) => ({
  item_name: p.item_name, pack_size: p.pack_size, retail_price: p.retail_price, wholesale_price: p.wholesale_price,
  min_wholesale_qty: p.min_wholesale_qty, stock_status: p.stock_status, aliases: p.aliases || "",
});
let dir, sheetRows;
const fakeSheets = () => ({
  lastPullAt: 0,
  status: {},
  configured: () => true,
  send: vi.fn(async () => {}),
  post: vi.fn(async () => ({ ok: true, seeded: seedProducts.length })),
  getProducts: vi.fn(async () => sheetRows),
});
const settle = () => new Promise((r) => setTimeout(r, 50));
beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), "sqb-sheets-"));
  sheetRows = seedProducts.map(plain);
});
afterEach(() => fs.rm(dir, { recursive: true, force: true }));

it("validates Sheet rows with the import rules and names the bad row", () => {
  expect(validateSheetRows(seedProducts.map(plain)).rows).toHaveLength(seedProducts.length);
  const bad = seedProducts.map(plain);
  bad[1] = { ...bad[1], wholesale_price: 999 };
  expect(validateSheetRows(bad).error).toMatch(/Sheet row 3/);
  expect(validateSheetRows([{ ...plain(seedProducts[0]), item_name: "=HYPERLINK(1)" }]).error).toMatch(/Sheet row 2/);
});

it("merges Sheet rows: keeps ids, updates changed prices, adds and removes products", () => {
  const old = seedProducts.map((p, i) => ({ ...p, id: "id" + i, created_at: "t0", updated_at: "t0" }));
  const rows = seedProducts.map(plain).slice(1);
  rows[0] = { ...rows[0], retail_price: rows[0].retail_price + 5 };
  rows.push({ item_name: "Butter Paper Sheets", pack_size: "500 sheets/pack", retail_price: 220, wholesale_price: 190, min_wholesale_qty: 5, stock_status: "In Stock", aliases: "" });
  const { next, changed } = mergeCatalog(old, rows, "t1", () => "new-id");
  expect(changed).toBe(true);
  expect(next).toHaveLength(rows.length);
  expect(next[0].id).toBe("id1");
  expect(next[0].updated_at).toBe("t1");
  expect(next.at(-1).id).toBe("new-id");
  expect(mergeCatalog(old, seedProducts.map(plain), "t1", () => "x").changed).toBe(false);
});

it("stores Sheet text starting with = + - @ as plain text", () => {
  expect(safeCell("=IMPORTXML(1)")).toBe("'=IMPORTXML(1)");
  expect(safeCell("150ml cups")).toBe("150ml cups");
  expect(safeCell(720)).toBe(720);
});

it("only accepts a real Apps Script web app URL and a long secret", () => {
  expect(new SheetsClient({ GOOGLE_SHEETS_WEBHOOK_URL: "https://script.google.com/macros/s/AKfy_abc-1/exec", GOOGLE_SHEETS_SECRET: "s".repeat(16) }).configured()).toBe(true);
  expect(new SheetsClient({ GOOGLE_SHEETS_WEBHOOK_URL: "https://evil.example/exec", GOOGLE_SHEETS_SECRET: "s".repeat(16) }).configured()).toBe(false);
  expect(new SheetsClient({ GOOGLE_SHEETS_WEBHOOK_URL: "https://script.google.com/macros/s/AKfy/exec", GOOGLE_SHEETS_SECRET: "short" }).configured()).toBe(false);
});

it("logs a quote row to the Sheet with the phone number masked", async () => {
  const sheets = fakeSheets();
  const { app } = await createApp({ ...cfg, DATA_DIR: dir }, { sheets });
  const r = await request(app).post("/api/chat").set("Origin", origin)
    .send({ message: "15 packs of 150ml paper cups, call me on 9876543210" });
  expect(r.body.quote.grand_total).toBe(720);
  await settle();
  const call = sheets.send.mock.calls.find((c) => c[0] === "quote");
  expect(call).toBeTruthy();
  expect(call[1]).toMatchObject({ total: 720, quote_code: r.body.quote.quote_code });
  expect(call[1].items).toMatch(/150ml Paper Cups/);
  expect(call[1].message).not.toContain("9876543210");
});

it("saves a callback request and sends it to the Sheet, after validating it", async () => {
  const sheets = fakeSheets();
  const { app, repo } = await createApp({ ...cfg, DATA_DIR: dir }, { sheets });
  const q = await request(app).post("/api/chat").set("Origin", origin).send({ message: "15 packs of 150ml paper cups" });
  const code = q.body.quote.quote_code;
  const bad = await request(app).post("/api/lead").set("Origin", origin).send({ name: "Ravi", phone: "123", quote_code: code, consent: true });
  expect(bad.status).toBe(400);
  const noConsent = await request(app).post("/api/lead").set("Origin", origin).send({ name: "Ravi", phone: "9876543210", quote_code: code });
  expect(noConsent.status).toBe(400);
  const ok = await request(app).post("/api/lead").set("Origin", origin).send({ name: "Ravi Kumar", phone: "98765 43210", quote_code: code, consent: true });
  expect(ok.status).toBe(200);
  await settle();
  const leads = await repo.read("leads");
  expect(leads.at(-1)).toMatchObject({ name: "Ravi Kumar", phone: "9876543210", total: 720, status: "New" });
  expect(sheets.send.mock.calls.some((c) => c[0] === "lead" && c[1].phone === "9876543210")).toBe(true);
});

it("price edits in the Sheet reach the bot; a bad row keeps the old prices", async () => {
  const sheets = fakeSheets();
  const { app, repo } = await createApp({ ...cfg, DATA_DIR: dir }, { sheets });
  sheetRows = seedProducts.map(plain).map((p) => (p.item_name === "150ml Paper Cups" ? { ...p, wholesale_price: 45 } : p));
  await request(app).get("/api/products");
  await settle();
  expect((await repo.read("products")).find((p) => p.item_name === "150ml Paper Cups").wholesale_price).toBe(45);

  sheets.lastPullAt = 0;
  sheetRows = sheetRows.map((p) => (p.item_name === "150ml Paper Cups" ? { ...p, wholesale_price: 500 } : p));
  await request(app).get("/api/products");
  await settle();
  expect((await repo.read("products")).find((p) => p.item_name === "150ml Paper Cups").wholesale_price).toBe(45);
  expect(sheets.status.last_error).toMatch(/Sheet row/);
});

it("fills an empty Products tab with the current price list", async () => {
  const sheets = fakeSheets();
  sheetRows = [];
  const { app } = await createApp({ ...cfg, DATA_DIR: dir }, { sheets });
  await request(app).get("/api/products");
  await settle();
  const seedCall = sheets.post.mock.calls.find((c) => c[0] === "products_seed");
  expect(seedCall[1].products).toHaveLength(seedProducts.length);
  expect(Object.keys(seedCall[1].products[0])).not.toContain("id");
});
