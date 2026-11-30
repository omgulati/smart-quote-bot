import { fileURLToPath } from "node:url";
import "dotenv/config";
import dotenv from "dotenv";
import { z } from "zod";
dotenv.config({ path: new URL("./.env", import.meta.url), quiet: true });
const schema = z.object({
  TOKEN_SECRET: z.string().min(32),
  IP_HASH_SALT: z.string().min(32),
  PORT: z.coerce.number().int().default(3001),
  NODE_ENV: z
    .enum(["development", "production", "test"])
    .default("development"),
  ALLOWED_ORIGIN: z.url().default("http://localhost:5173"),
  TRUST_PROXY: z.enum(["true", "false"]).default("false"),
  ALLOW_REGISTRATION: z.enum(["true", "false"]).default("true"),
});
export function loadConfig() {
  const r = schema.safeParse(process.env);
  if (!r.success)
    throw Error(
      "Configuration invalid: TOKEN_SECRET and IP_HASH_SALT must each contain at least 32 characters; check server/.env.",
    );
  const c = r.data;
  return {
    ...c,
    // "blob" on Vercel (set STORAGE=blob there); "file" everywhere else.
    STORAGE: process.env.STORAGE === "blob" ? "blob" : "file",
    DATA_DIR:
      process.env.DATA_DIR || fileURLToPath(new URL("./data/", import.meta.url)),
    LLM_PROVIDER: process.env.LLM_PROVIDER || "",
    LLM_MODEL: process.env.LLM_MODEL || "",
    LLM_FALLBACK_MODELS: process.env.LLM_FALLBACK_MODELS || "",
    LLM_API_KEY: process.env.LLM_API_KEY || "",
    LLM_BASE_URL: process.env.LLM_BASE_URL || "",
    LLM_DAILY_LIMIT: Number(process.env.LLM_DAILY_LIMIT || 1000),
    LLM_TIMEOUT_MS: Number(process.env.LLM_TIMEOUT_MS || 20000),
    LLM_TOTAL_BUDGET_MS: Number(process.env.LLM_TOTAL_BUDGET_MS || 12000),
    EMBEDDING_PROVIDER: process.env.EMBEDDING_PROVIDER || "",
    EMBEDDING_MODEL: process.env.EMBEDDING_MODEL || "",
    EMBEDDING_API_KEY:
      process.env.EMBEDDING_API_KEY || process.env.LLM_API_KEY || "",
    EMBEDDING_BASE_URL: process.env.EMBEDDING_BASE_URL || "",
    EMBEDDING_DAILY_LIMIT: Number(process.env.EMBEDDING_DAILY_LIMIT || 5000),
    GOOGLE_SHEETS_WEBHOOK_URL: (process.env.GOOGLE_SHEETS_WEBHOOK_URL || "").trim(),
    GOOGLE_SHEETS_SECRET: process.env.GOOGLE_SHEETS_SECRET || "",
    WIDGET_ALLOWED_ORIGINS: (process.env.WIDGET_ALLOWED_ORIGINS || "")
      .split(",")
      .filter(Boolean),
  };
}
