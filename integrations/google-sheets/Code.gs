/**
 * Smart Quote Bot CRM: Google Apps Script for the shop's Google Sheet.
 *
 * Setup (about 5 minutes, see SETUP.md "Google Sheet CRM"):
 *  1. Create a Google Sheet. Extensions > Apps Script. Paste this file.
 *  2. Project Settings > Script properties > add SECRET = the value of
 *     GOOGLE_SHEETS_SECRET from the app (any long random string).
 *  3. Run setup() once and allow access to the sheet.
 *  4. Deploy > New deployment > Web app. Execute as: Me.
 *     Who has access: Anyone. Copy the Web app URL into the app as
 *     GOOGLE_SHEETS_WEBHOOK_URL.
 *
 * Tabs:
 *  Quotes        every customer quote; edit Status and Owner notes (the CRM)
 *  Leads         "call me back" requests with name and phone
 *  Products      the price list; edits sync to the bot about once a minute
 *  Daily Summary formulas only, updates by itself
 */

const QUOTES = "Quotes";
const LEADS = "Leads";
const PRODUCTS = "Products";
const SUMMARY = "Daily Summary";
const HEADERS = {
  Quotes: ["Date & time", "Quote code", "Channel", "Customer message", "Items", "Grand total (₹)", "Not in catalog", "Intent", "Mode", "Status", "Owner notes"],
  Leads: ["Date & time", "Name", "Phone", "Quote code", "Items", "Grand total (₹)", "Status", "Owner notes"],
  Products: ["item_name", "pack_size", "retail_price", "wholesale_price", "min_wholesale_qty", "stock_status", "aliases"],
};
const STATUSES = ["New", "Contacted", "Won", "Lost", "Info"];

// Optional: paste the app's GOOGLE_SHEETS_SECRET here instead of using a
// Script property. Never commit a filled-in copy of this file.
const SECRET_FALLBACK = "";

function secret_() {
  return PropertiesService.getScriptProperties().getProperty("SECRET") || SECRET_FALLBACK;
}

/** Text starting with = + - @ would run as a formula; store it as plain text. */
function safe_(v) {
  if (typeof v !== "string") return v;
  return /^[=+\-@\t\r]/.test(v) ? "'" + v : v;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function sheet_(name) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  return ss.getSheetByName(name) || ss.insertSheet(name);
}

/** Run once from the Apps Script editor. Safe to run again. */
function setup() {
  [QUOTES, LEADS, PRODUCTS].forEach((name) => {
    const sh = sheet_(name);
    const head = HEADERS[name];
    sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight("bold").setBackground("#FBF1E0");
    sh.setFrozenRows(1);
  });
  const statusRule = SpreadsheetApp.newDataValidation().requireValueInList(STATUSES, true).setAllowInvalid(false).build();
  sheet_(QUOTES).getRange("J2:J").setDataValidation(statusRule);
  sheet_(LEADS).getRange("G2:G").setDataValidation(statusRule);
  const stockRule = SpreadsheetApp.newDataValidation().requireValueInList(["In Stock", "Out of Stock"], true).setAllowInvalid(false).build();
  sheet_(PRODUCTS).getRange("F2:F").setDataValidation(stockRule);
  sheet_(QUOTES).getRange("F2:F").setNumberFormat("₹#,##0.00");
  sheet_(LEADS).getRange("F2:F").setNumberFormat("₹#,##0.00");

  const sum = sheet_(SUMMARY);
  sum.clear();
  sum.getRange("A1").setFormula(
    "=QUERY(Quotes!A2:K, \"select toDate(A), count(B), sum(F), count(G) where A is not null group by toDate(A) order by toDate(A) desc label toDate(A) 'Date', count(B) 'Chats', sum(F) 'Value quoted (₹)', count(G) 'Not in catalog'\", 0)"
  );
  sum.getRange("F1").setFormula(
    "=QUERY(Leads!A2:H, \"select toDate(A), count(B) where A is not null group by toDate(A) order by toDate(A) desc label toDate(A) 'Date', count(B) 'Callback requests'\", 0)"
  );
  sum.getRange("I1").setFormula(
    "=QUERY(Quotes!A2:K, \"select count(B), sum(F) where J = 'Won' label count(B) 'Won quotes', sum(F) 'Won value (₹)'\", 0)"
  );
  sum.getRange("A1:J1").setFontWeight("bold");
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const first = ss.getSheetByName("Sheet1");
  if (first && first.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(first);
  return "Setup complete";
}

/** GET ?action=products : the price list, read by the app about once a minute. */
function doGet(e) {
  if (e && e.parameter && e.parameter.action === "products") {
    const sh = sheet_(PRODUCTS);
    const last = sh.getLastRow();
    if (last < 2) return json_({ ok: true, products: [] });
    const rows = sh.getRange(2, 1, last - 1, HEADERS.Products.length).getValues();
    const products = rows
      .filter((r) => String(r[0]).trim() !== "")
      .map((r) => ({
        item_name: String(r[0]).trim(),
        pack_size: String(r[1]).trim(),
        retail_price: Number(r[2]),
        wholesale_price: Number(r[3]),
        min_wholesale_qty: Number(r[4]),
        stock_status: String(r[5]).trim(),
        aliases: String(r[6] || "").trim(),
      }));
    return json_({ ok: true, products: products });
  }
  return json_({ ok: true, service: "Smart Quote Bot CRM" });
}

/** POST from the app: { secret, action: "quote" | "lead" | "products_seed" | "ping", ... } */
function doPost(e) {
  let body;
  try {
    body = JSON.parse(e.postData.contents);
  } catch (err) {
    return json_({ ok: false, error: "Invalid JSON" });
  }
  if (!secret_() || body.secret !== secret_()) return json_({ ok: false, error: "Unauthorized" });
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    if (body.action === "ping") return json_({ ok: true });
    if (body.action === "quote") {
      sheet_(QUOTES).appendRow([
        new Date(body.at), safe_(body.quote_code), safe_(body.channel), safe_(body.message),
        safe_(body.items), Number(body.total) || 0, safe_(body.unmatched), safe_(body.intent),
        safe_(body.mode), Number(body.total) > 0 ? "New" : "Info", "",
      ]);
      return json_({ ok: true });
    }
    if (body.action === "lead") {
      sheet_(LEADS).appendRow([
        new Date(body.at), safe_(body.name), "'" + String(body.phone).replace(/\D/g, ""),
        safe_(body.quote_code), safe_(body.items), Number(body.total) || 0, "New", "",
      ]);
      return json_({ ok: true });
    }
    if (body.action === "products_seed") {
      const sh = sheet_(PRODUCTS);
      if (sh.getLastRow() > 1) return json_({ ok: true, skipped: "Products tab already has data" });
      const rows = (body.products || []).map((p) => [
        safe_(p.item_name), safe_(p.pack_size), p.retail_price, p.wholesale_price,
        p.min_wholesale_qty, p.stock_status, safe_(p.aliases || ""),
      ]);
      if (rows.length) sh.getRange(2, 1, rows.length, rows[0].length).setValues(rows);
      return json_({ ok: true, seeded: rows.length });
    }
    return json_({ ok: false, error: "Unknown action" });
  } finally {
    lock.releaseLock();
  }
}
