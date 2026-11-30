import { fileURLToPath } from "node:url";
import express from "express";
import helmet from "helmet";
import cors from "cors";
import cookieParser from "cookie-parser";
import { rateLimit } from "express-rate-limit";
import multer from "multer";
import Papa from "papaparse";
import { z } from "zod";
import { randomUUID, randomBytes, timingSafeEqual } from "node:crypto";
import path from "node:path";
import { createRepository } from "./lib/repo/index.js";
import {
  products as seed,
  settings as defaultSettings,
  policy,
} from "./lib/seed.js";
import { chunk } from "./lib/rag/chunker.js";
import {
  productSchema,
  validateProducts,
  chatSchema,
  settingsSchema,
  text,
} from "./lib/schemas.js";
import { Providers } from "./lib/providers.js";
import { Retriever } from "./lib/rag/indexer.js";
import { createChat, answerPolicy } from "./lib/chat.js";
import {
  hashPassword,
  checkPassword,
  passwordValid,
  sign,
  verify,
} from "./lib/auth.js";
import { originGuard, cleanBody, hash, mask } from "./lib/security.js";
import { waitUntil } from "@vercel/functions";
import { SheetsClient, validateSheetRows, mergeCatalog, safeCell } from "./lib/sheets.js";
const now = () => new Date().toISOString();
const fail = (status, message) => Object.assign(Error(message), { status });
const publicUser = (u) => ({ id: u.id, email: u.email, role: u.role });
export async function createApp(config, options = {}) {
  const repo = options.repo || createRepository(config);
  await repo.read("products", seed);
  await repo.read("settings", defaultSettings);
  const doc = {
    id: "shop-policy",
    title: "Shop Policies (sample: edit for your shop)",
    text: policy,
    source_type: "editor",
    created_at: now(),
    updated_at: now(),
  };
  await repo.read("kb_docs", [doc]);
  await repo.read(
    "kb_chunks",
    chunk(policy).map((c, i) => ({
      ...c,
      id: "policy-" + i,
      doc_id: doc.id,
      title: doc.title,
    })),
  );
  for (const name of ["users", "logs", "audit", "api_keys", "leads"])
    await repo.read(name, []);
  const providers = options.providers || new Providers(config),
    retriever = new Retriever(repo, providers);
  await retriever.refresh();
  const chat = createChat(repo, retriever, providers, config);
  const app = express();
  app.disable("x-powered-by");
  if (config.TRUST_PROXY === "true") app.set("trust proxy", 1);
  const audit = async (actor, action, target = "") =>
    repo.update("audit", (v) =>
      [...v, { id: randomUUID(), at: now(), actor, action, target }].slice(
        -2000,
      ),
    );
  // ---- Google Sheet CRM (optional; off unless both env vars are set) ----
  const sheets = options.sheets || new SheetsClient(config, options.fetcher);
  // Finish Sheet work after the reply is sent (Vercel keeps the function alive for it).
  const background = (p) => waitUntil(Promise.resolve(p).catch(() => {}));
  async function syncFromSheet(force = false) {
    if (!sheets.configured()) return { skipped: "Google Sheet not connected" };
    if (!force && Date.now() - sheets.lastPullAt < 60000) return { skipped: "synced recently" };
    sheets.lastPullAt = Date.now();
    try {
      const raw = await sheets.getProducts();
      const current = await repo.read("products");
      if (!raw.length) {
        // Empty Products tab: fill it with the current price list once.
        const r = await sheets.post("products_seed", {
          products: current.map(({ item_name, pack_size, retail_price, wholesale_price, min_wholesale_qty, stock_status, aliases }) =>
            ({ item_name, pack_size, retail_price, wholesale_price, min_wholesale_qty, stock_status, aliases })),
        });
        sheets.status = { last_sync_at: now(), last_sync_result: "Copied " + (r.seeded || 0) + " products to the Sheet", last_error: null };
        return sheets.status;
      }
      const v = validateSheetRows(raw);
      if (v.error) throw Error(v.error + ". The bot keeps the previous prices until this is fixed.");
      if (!mergeCatalog(current, v.rows, now(), randomUUID).changed) {
        sheets.status = { last_sync_at: now(), last_sync_result: "No changes", last_error: null };
        return sheets.status;
      }
      await repo.update("products", async (old) => {
        const m = mergeCatalog(old, v.rows, now(), randomUUID);
        if (m.changed) await repo.backup(old);
        return m.next;
      });
      await audit("google-sheet", "catalog_sheet_sync", v.rows.length + " products");
      void retriever.refresh();
      sheets.status = { last_sync_at: now(), last_sync_result: "Updated " + v.rows.length + " products from the Sheet", last_error: null };
      return sheets.status;
    } catch (e) {
      sheets.status = { ...sheets.status, last_sync_at: now(), last_error: e.message };
      return sheets.status;
    }
  }
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", "data:", "blob:"],
          connectSrc: ["'self'"],
          fontSrc: ["'self'", "data:"],
          workerSrc: ["'self'"],
          manifestSrc: ["'self'"],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
          frameAncestors: ["'none'"],
          upgradeInsecureRequests: config.NODE_ENV === "production" ? [] : null,
        },
      },
      referrerPolicy: { policy: "no-referrer" },
      strictTransportSecurity: config.NODE_ENV === "production",
    }),
  );
  app.use(async (req, res, next) => {
    if (req.path === "/embed") {
      const settings = await repo.read("settings");
      const origins = [
        ...new Set([
          ...config.WIDGET_ALLOWED_ORIGINS,
          ...settings.widget_allowed_origins,
        ]),
      ].filter((v) => /^https?:\/\/[\w.:-]+$/.test(v));
      res.removeHeader("X-Frame-Options");
      res.setHeader(
        "Content-Security-Policy",
        String(res.getHeader("Content-Security-Policy")).replace(
          /frame-ancestors [^;]+/,
          "frame-ancestors 'self' " + origins.join(" "),
        ),
      );
    }
    next();
  });
  app.use((req, res, next) =>
    req.path.startsWith("/api/v1/")
      ? next()
      : cors({ origin: config.ALLOWED_ORIGIN, credentials: true })(
          req,
          res,
          next,
        ),
  );
  app.use(originGuard(config));
  app.use(express.json({ limit: "2mb" }));
  app.use(cookieParser());
  app.use(cleanBody);
  app.use("/api", (req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  const limiter = (limit, windowMs) =>
    rateLimit({
      limit,
      windowMs,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      message: { error: "Too many requests. Please try again later." },
    });
  app.use("/api", limiter(300, 15 * 60000));
  const chatLimit = limiter(15, 60000),
    loginLimit = limiter(10, 15 * 60000),
    registerLimit = limiter(5, 3600000);
  const auth = async (req, res, next) => {
    const token = verify(req.cookies.sqb_session || "", config.TOKEN_SECRET);
    const u =
      token &&
      (await repo.read("users")).find(
        (u) => u.id === token.sub && u.token_version === token.ver,
      );
    if (!u) throw fail(401, "Please sign in.");
    req.user = u;
    next();
  };
  const admin = (req, res, next) => {
    if (req.user.role !== "admin") throw fail(403, "Admin access required.");
    next();
  };
  app.use("/api/admin", auth, admin);
  const cookie = {
    httpOnly: true,
    sameSite: "strict",
    secure: config.NODE_ENV === "production",
    path: "/api",
    maxAge: 8 * 3600000,
  };
  const credentials = z
    .object({
      email: z
        .email()
        .max(254)
        .transform((s) => s.toLowerCase()),
      password: z.string().max(128),
    })
    .strict();
  app.get("/api/health", (req, res) =>
    res.json({
      ok: true,
      llm_configured: providers.configured(),
      llm_provider: config.LLM_PROVIDER || null,
      embeddings_configured: providers.configured("EMBEDDING"),
      index_status: retriever.status(),
      sheets_configured: sheets.configured(),
    }),
  );
  app.get("/api/settings", async (req, res) =>
    res.json({
      ...(await repo.read("settings")),
      allow_registration: config.ALLOW_REGISTRATION === "true",
    }),
  );
  app.get("/api/products", async (req, res) => {
    z.object({ q: text(1000).optional() })
      .strict()
      .parse(req.query);
    background(syncFromSheet());
    const all = await repo.read("products");
    res.json(
      req.query.q
        ? (await retriever.search(req.query.q)).products.map((x) =>
            all.find((p) => p.id === x.id),
          )
        : all,
    );
  });
  app.get("/api/catalog-meta", async (req, res) => {
    const p = await repo.read("products");
    res.json({
      count: p.length,
      updated_at:
        p
          .map((x) => x.updated_at)
          .sort()
          .at(-1) || null,
    });
  });
  app.post("/api/auth/register", registerLimit, async (req, res) => {
    if (config.ALLOW_REGISTRATION !== "true")
      throw fail(403, "Registration is disabled.");
    const body = credentials.parse(req.body);
    if (!passwordValid(body.password))
      throw fail(
        400,
        "Use 8–128 characters, a letter and a number, and avoid common passwords.",
      );
    const password = await hashPassword(body.password);
    await repo.update("users", (users) =>
      users.some((u) => u.email === body.email)
        ? users
        : [
            ...users,
            {
              id: randomUUID(),
              email: body.email,
              ...password,
              role: users.length ? "user" : "admin",
              token_version: 0,
              failed_logins: 0,
              locked_until: null,
              created_at: now(),
            },
          ],
    );
    res
      .status(201)
      .json({ message: "If eligible, your account is ready. Please sign in." });
  });
  app.post("/api/auth/login", loginLimit, async (req, res) => {
    const body = credentials.parse(req.body);
    let user,
      success = false;
    await repo.update("users", async (users) => {
      user = users.find((u) => u.email === body.email);
      if (!user) {
        await hashPassword(body.password, "00000000000000000000000000000000");
        return users;
      }
      if (Date.parse(user.locked_until) > Date.now()) return users;
      if (await checkPassword(body.password, user)) {
        success = true;
        user.failed_logins = 0;
        user.locked_until = null;
        user.last_login_at = now();
      } else {
        user.failed_logins++;
        if (user.failed_logins >= 5)
          user.locked_until = new Date(Date.now() + 900000).toISOString();
      }
      return users;
    });
    await audit(
      user?.id || "anonymous",
      success ? "login_success" : "login_failure",
    );
    if (!success) throw fail(401, "Invalid email or password.");
    res
      .cookie("sqb_session", sign(user, config.TOKEN_SECRET), cookie)
      .json(publicUser(user));
  });
  app.get("/api/auth/me", auth, (req, res) => res.json(publicUser(req.user)));
  app.post("/api/auth/logout", auth, async (req, res) => {
    await repo.update("users", (v) =>
      v.map((u) =>
        u.id === req.user.id ? { ...u, token_version: u.token_version + 1 } : u,
      ),
    );
    await audit(req.user.id, "logout");
    res
      .clearCookie("sqb_session", { ...cookie, maxAge: undefined })
      .json({ ok: true });
  });
  app.post("/api/chat", chatLimit, async (req, res) => {
    const body = chatSchema.parse(req.body);
    background(syncFromSheet());
    const { timings = [], ...result } = await chat(body, req.ip, body.channel);
    const q = result.quote;
    if (sheets.configured() && q && ["quote", "stock_check", "product_info", "negotiation", "policy_question", "complaint"].includes(result.intent))
      background(sheets.send("quote", {
        at: now(),
        quote_code: q.quote_code,
        channel: body.channel || "web",
        message: safeCell(mask(body.message)),
        items: safeCell((q.lines || []).map((l) => `${l.item_name} × ${l.packs} packs`).join("; ")),
        total: q.grand_total || 0,
        unmatched: safeCell((q.unmatched || []).join(", ")),
        intent: result.intent,
        mode: result.mode,
      }));
    // Standard Server-Timing header: step durations, visible in browser dev tools.
    res.setHeader(
      "Server-Timing",
      timings
        .map((t) => `${t.name};dur=${t.ms}` + (t.desc ? `;desc="${String(t.desc).replace(/[^\w .:-]/g, "").slice(0, 80)}"` : ""))
        .join(", "),
    );
    res.json(result);
  });
  async function mutateProducts(req, fn, backup = true) {
    const result = await repo.update("products", async (old) => {
      const next = await fn(structuredClone(old));
      validateProducts(next.map(({ id, created_at, updated_at, ...p }) => p));
      if (backup) await repo.backup(old);
      return next;
    });
    await audit(
      req.user.id,
      "catalog_" + req.method,
      req.params.id || "catalog",
    );
    void retriever.refresh();
    return result;
  }
  const stamp = (p) => ({
    ...p,
    id: randomUUID(),
    created_at: now(),
    updated_at: now(),
  });
  const leadLimit = limiter(5, 3600000);
  app.post("/api/lead", leadLimit, async (req, res) => {
    const b = z
      .object({
        name: z.string().trim().regex(/^[\p{L} .'-]{2,60}$/u, "Enter your name (letters only)."),
        phone: z.string().trim().max(20).transform((v) => v.replace(/\D/g, "")).refine((v) => /^\d{10,13}$/.test(v), "Enter a 10 to 13 digit phone number."),
        quote_code: z.string().regex(/^Q-\d{8}-[0-9A-F]{4}$/).optional(),
        consent: z.literal(true, { message: "Please allow the shop to call you." }),
      })
      .strict()
      .parse(req.body);
    const logEntry = b.quote_code ? (await repo.read("logs")).find((l) => l.quote_code === b.quote_code) : null;
    const lead = {
      id: randomUUID(),
      at: now(),
      name: b.name,
      phone: b.phone,
      quote_code: b.quote_code || "",
      items: logEntry?.items_summary || "",
      total: logEntry?.grand_total || 0,
      status: "New",
    };
    await repo.update("leads", (v) => [...v, lead].slice(-2000));
    if (sheets.configured())
      background(sheets.send("lead", { ...lead, name: safeCell(lead.name), items: safeCell(lead.items) }));
    res.json({ ok: true });
  });
  app.get("/api/admin/sheets", (req, res) =>
    res.json({ configured: sheets.configured(), ...sheets.status }),
  );
  app.post("/api/admin/sheets/sync", async (req, res) => {
    if (!sheets.configured()) throw fail(400, "Google Sheet is not connected. Set GOOGLE_SHEETS_WEBHOOK_URL and GOOGLE_SHEETS_SECRET.");
    res.json({ configured: true, ...(await syncFromSheet(true)) });
  });
  app.post("/api/admin/products/import", async (req, res) => {
    const b = z
      .object({
        mode: z.enum(["merge", "replace"]),
        rows: z.array(productSchema).max(1000).min(1),
      })
      .strict()
      .parse(req.body);
    validateProducts(b.rows);
    res.json(
      await mutateProducts(req, (old) => {
        if (b.mode === "replace") return b.rows.map(stamp);
        for (const row of b.rows) {
          const existing = old.find(
            (p) =>
              (p.item_name + "|" + p.pack_size).toLowerCase() ===
              (row.item_name + "|" + row.pack_size).toLowerCase(),
          );
          if (existing) Object.assign(existing, row, { updated_at: now() });
          else old.push(stamp(row));
        }
        return old;
      }),
    );
  });
  app.post("/api/admin/products/bulk-price", async (req, res) => {
    const b = z
      .object({
        percent: z.number().min(-50).max(100),
        field: z.enum(["retail_price", "wholesale_price", "both"]),
        ids: z.array(z.string()).max(1000).optional(),
      })
      .strict()
      .parse(req.body);
    res.json(
      await mutateProducts(req, (old) =>
        old.map((p) => {
          if (b.ids && !b.ids.includes(p.id)) return p;
          for (const f of ["retail_price", "wholesale_price"])
            if (b.field === "both" || b.field === f)
              p[f] = Math.round(p[f] * (1 + b.percent / 100) * 100) / 100;
          return { ...p, updated_at: now() };
        }),
      ),
    );
  });
  app.post("/api/admin/products", async (req, res) => {
    const p = productSchema.parse(req.body);
    res
      .status(201)
      .json(await mutateProducts(req, (old) => [...old, stamp(p)], false));
  });
  app.put("/api/admin/products/:id", async (req, res) => {
    const p = productSchema.parse(req.body);
    res.json(
      await mutateProducts(req, (old) => {
        if (!old.some((p) => p.id === req.params.id))
          throw fail(404, "Product not found.");
        return old.map((x) =>
          x.id === req.params.id ? { ...x, ...p, updated_at: now() } : x,
        );
      }),
    );
  });
  app.patch("/api/admin/products/:id", async (req, res) => {
    const b = z
      .object({ stock_status: z.enum(["In Stock", "Out of Stock"]) })
      .strict()
      .parse(req.body);
    res.json(
      await mutateProducts(req, (old) => {
        if (!old.some((p) => p.id === req.params.id))
          throw fail(404, "Product not found.");
        return old.map((p) =>
          p.id === req.params.id ? { ...p, ...b, updated_at: now() } : p,
        );
      }),
    );
  });
  app.delete("/api/admin/products/:id", async (req, res) =>
    res.json(
      await mutateProducts(req, (old) =>
        old.filter((p) => p.id !== req.params.id),
      ),
    ),
  );
  app.get("/api/admin/backups", async (req, res) =>
    res.json(await repo.backups()),
  );
  app.post("/api/admin/backups/:name/restore", async (req, res) => {
    z.object({}).strict().parse(req.body);
    const restored = await repo.restoreData(req.params.name);
    res.json(
      await mutateProducts(req, () =>
        restored.map((p) => ({ ...p, updated_at: now() })),
      ),
    );
  });
  app.put("/api/settings", auth, admin, async (req, res) => {
    const b = settingsSchema.parse(req.body);
    await repo.update("settings", () => ({ ...b, updated_at: now() }));
    await audit(req.user.id, "settings_update");
    res.json({ ok: true });
  });
  async function saveDoc(req, b, id) {
    await repo.update("kb_docs", (docs) => {
      if (id && !docs.some((d) => d.id === id))
        throw fail(404, "Document not found.");
      const chunks = chunk(b.text);
      const doc = {
        ...b,
        id: id || randomUUID(),
        source_type: "editor",
        char_count: b.text.length,
        chunk_count: chunks.length,
        created_at: docs.find((d) => d.id === id)?.created_at || now(),
        updated_at: now(),
      };
      return [...docs.filter((d) => d.id !== doc.id), doc];
    });
    await refreshChunks();
    await audit(req.user.id, "knowledge_save", id || b.title);
  }
  async function refreshChunks() {
    const docs = await repo.read("kb_docs");
    await repo.update("kb_chunks", () =>
      docs.flatMap((d) =>
        chunk(d.text).map((c, i) => ({
          ...c,
          id: d.id + "-" + i,
          doc_id: d.id,
          title: d.title,
        })),
      ),
    );
    void retriever.refresh();
  }
  const docSchema = z
    .object({ title: text(120).min(1), text: text(200000).min(1) })
    .strict();
  app.get("/api/admin/kb", async (req, res) =>
    res.json(await repo.read("kb_docs")),
  );
  app.post("/api/admin/kb", async (req, res) => {
    await saveDoc(req, docSchema.parse(req.body));
    res.status(201).json({ ok: true });
  });
  app.put("/api/admin/kb/:id", async (req, res) => {
    await saveDoc(req, docSchema.parse(req.body), req.params.id);
    res.json({ ok: true });
  });
  app.delete("/api/admin/kb/:id", async (req, res) => {
    await repo.update("kb_docs", (v) =>
      v.filter((d) => d.id !== req.params.id),
    );
    await refreshChunks();
    await audit(req.user.id, "knowledge_delete", req.params.id);
    res.json({ ok: true });
  });
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 1 },
  });
  app.post(
    "/api/admin/kb/upload",
    limiter(20, 3600000),
    upload.single("file"),
    async (req, res) => {
      const file = req.file;
      if (!file) throw fail(400, "Choose one text, Markdown or PDF document.");
      const ext = path.extname(file.originalname).toLowerCase();
      let textValue;
      if (ext === ".pdf") {
        if (!file.buffer.subarray(0, 5).equals(Buffer.from("%PDF-")))
          throw fail(400, "Invalid PDF signature.");
        try {
          const { PDFParse } = await import("pdf-parse");
          const parser = new PDFParse({ data: new Uint8Array(file.buffer) });
          try {
            textValue = (await parser.getText()).text;
          } finally {
            await parser.destroy();
          }
        } catch {
          throw fail(400, "Could not read PDF text.");
        }
      } else if ([".txt", ".md"].includes(ext)) {
        try {
          textValue = new TextDecoder("utf-8", { fatal: true }).decode(
            file.buffer,
          );
        } catch {
          throw fail(400, "Text must use UTF-8.");
        }
        if (textValue.includes("\0"))
          throw fail(400, "Binary content is not allowed.");
      } else throw fail(400, "Only .txt, .md and .pdf are supported.");
      await saveDoc(
        req,
        docSchema.parse({
          title: file.originalname.slice(0, 120),
          text: textValue
            .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, "")
            .slice(0, 200000),
        }),
      );
      res.status(201).json({ ok: true });
    },
  );
  app.get("/api/admin/rag/status", (req, res) => res.json(retriever.status()));
  app.post("/api/admin/rag/reindex", async (req, res) => {
    z.object({}).strict().parse(req.body);
    void retriever.refresh(true);
    await audit(req.user.id, "reindex");
    res.status(202).json(retriever.status());
  });
  app.post("/api/admin/rag/debug", async (req, res) => {
    const b = z
      .object({ query: text(1000).min(1) })
      .strict()
      .parse(req.body);
    res.json(await retriever.search(b.query));
  });
  app.get("/api/admin/insights", async (req, res) => {
    const { days } = z
      .object({
        days: z.coerce
          .number()
          .refine((v) => [7, 30].includes(v))
          .default(7),
      })
      .strict()
      .parse(req.query);
    const logs = (await repo.read("logs")).filter(
      (l) => Date.parse(l.created_at) > Date.now() - days * 86400000,
    );
    const demand = {};
    for (const l of logs)
      for (const t of [
        ...l.unmatched_items,
        ...(l.unanswered_policy ? [l.unanswered_policy] : []),
      ]) {
        const key = t.toLowerCase();
        demand[key] = (demand[key] || 0) + 1;
      }
    res.json({
      quotes: logs.length,
      total: logs.reduce((s, l) => s + l.grand_total, 0),
      basic: logs.filter((l) => l.mode === "basic").length,
      kb: logs.filter((l) => l.answered_from_kb).length,
      demand: Object.entries(demand)
        .map(([text, count]) => ({ text, count }))
        .sort((a, b) => b.count - a.count),
      complaints: logs
        .filter((l) => l.complaint)
        .map((l) => ({ id: l.id, text: l.complaint, at: l.created_at, channel: l.channel }))
        .reverse(),
      leads: (await repo.read("leads")).slice(-50).reverse(),
      logs: logs.slice(-100).reverse(),
    });
  });
  app.get("/api/admin/insights/demand.csv", async (req, res) => {
    const logs = await repo.read("logs");
    res
      .type("text/csv")
      .attachment("demand.csv")
      .send(
        Papa.unparse(
          logs.flatMap((l) =>
            l.unmatched_items.map((t) => ({
              request: t,
              at: l.created_at,
              channel: l.channel,
            })),
          ),
          { escapeFormulae: true },
        ),
      );
  });
  app.delete("/api/admin/logs", async (req, res) => {
    await repo.update("logs", () => []);
    await audit(req.user.id, "logs_clear");
    res.json({ ok: true });
  });
  app.get("/api/admin/audit", async (req, res) => {
    const b = z
      .object({ page: z.coerce.number().int().min(1).default(1) })
      .strict()
      .parse(req.query);
    res.json(
      (await repo.read("audit"))
        .reverse()
        .slice((b.page - 1) * 50, b.page * 50),
    );
  });
  app.get("/api/admin/api-keys", async (req, res) =>
    res.json((await repo.read("api_keys")).map(({ key_hash, ...k }) => k)),
  );
  app.post("/api/admin/api-keys", async (req, res) => {
    const b = z
      .object({
        name: text(80).min(1),
        scopes: z
          .array(z.enum(["quote", "ask", "catalog:read"]))
          .min(1)
          .max(3),
      })
      .strict()
      .parse(req.body);
    const key =
      "sqb_live_" +
      Array.from(
        randomBytes(32),
        (b) =>
          "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"[
            b % 62
          ],
      ).join("");
    const record = {
      ...b,
      id: randomUUID(),
      key_hash: hash(key),
      prefix: key.slice(0, 12),
      created_at: now(),
      last_used_at: null,
      revoked: false,
    };
    await repo.update("api_keys", (v) => [...v, record]);
    await audit(req.user.id, "api_key_create", record.id);
    res.status(201).json({ key, id: record.id });
  });
  app.delete("/api/admin/api-keys/:id", async (req, res) => {
    await repo.update("api_keys", (v) =>
      v.map((k) => (k.id === req.params.id ? { ...k, revoked: true } : k)),
    );
    await audit(req.user.id, "api_key_revoke", req.params.id);
    res.json({ ok: true });
  });
  const keyRate = rateLimit({
    windowMs: 60000,
    limit: 60,
    keyGenerator: (req) => req.apiKey.id,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: "API key rate limit reached." },
  });
  const keyAuth = (scope) => async (req, res, next) => {
    const h = Buffer.from(
      hash((req.get("authorization") || "").replace(/^Bearer /, "")),
      "hex",
    );
    const key = (await repo.read("api_keys")).find((k) => {
      const b = Buffer.from(k.key_hash, "hex");
      return b.length === h.length && timingSafeEqual(h, b) && !k.revoked;
    });
    if (!key) throw fail(401, "Invalid API key.");
    if (!key.scopes.includes(scope)) throw fail(403, "API key scope required.");
    req.apiKey = key;
    await repo.update("api_keys", (v) =>
      v.map((k) => (k.id === key.id ? { ...k, last_used_at: now() } : k)),
    );
    next();
  };
  app.post("/api/v1/quote", keyAuth("quote"), keyRate, async (req, res) =>
    res.json(await chat(chatSchema.parse(req.body), req.ip, "api")),
  );
  app.post("/api/v1/ask", keyAuth("ask"), keyRate, async (req, res) => {
    const { question } = z
      .object({ question: text(1000).min(1) })
      .strict()
      .parse(req.body);
    const result = await answerPolicy(
      question,
      await retriever.search(question),
      providers,
    );
    await repo.update("logs", (v) =>
      [
        ...v.filter(
          (l) => Date.parse(l.created_at) > Date.now() - 30 * 86400000,
        ),
        {
          id: randomUUID(),
          created_at: now(),
          message_masked: mask(question),
          intent: "policy_question",
          mode: providers.configured() ? "llm" : "basic",
          unmatched_items: [],
          unanswered_policy: result.answerable ? null : mask(question),
          grand_total: 0,
          channel: "api",
          answered_from_kb: result.answerable,
          ip_hash: hash(req.ip + config.IP_HASH_SALT),
        },
      ].slice(-2000),
    );
    res.json(result);
  });
  app.get(
    "/api/v1/products",
    keyAuth("catalog:read"),
    keyRate,
    async (req, res) => res.json(await repo.read("products")),
  );
  app.get("/api/v1/openapi.yaml", (req, res) =>
    res.sendFile(fileURLToPath(new URL("../docs/openapi.yaml", import.meta.url))),
  );
  app.get("/widget.js", (req, res) =>
    res.sendFile(fileURLToPath(new URL("./public/widget.js", import.meta.url))),
  );
  app.use(express.static(fileURLToPath(new URL("../client/dist", import.meta.url))));
  app.get(["/", "/embed"], (req, res) =>
    res.sendFile(
      fileURLToPath(new URL("../client/dist/index.html", import.meta.url)),
    ),
  );
  app.use("/api", (req, res) =>
    res.status(404).json({ error: "Endpoint not found." }),
  );
  app.use((err, req, res, next) => {
    const status =
      err instanceof z.ZodError
        ? 400
        : err.code === "LIMIT_FILE_SIZE"
          ? 413
          : err.status || (err instanceof SyntaxError ? 400 : 500);
    res.status(status).json({
      error:
        err instanceof z.ZodError
          ? err.issues
              .map((i) => i.path.join(".") + ": " + i.message)
              .join("; ")
              .slice(0, 600)
          : err.code === "LIMIT_FILE_SIZE"
            ? "File exceeds 5 MB."
            : err.status
              ? err.message
              : "Request could not be completed.",
    });
  });
  return { app, repo, retriever, providers };
}
