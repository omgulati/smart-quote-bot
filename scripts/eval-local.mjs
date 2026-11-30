// Runs the HTTP quote evaluation against a throwaway local app instance with a
// temporary data folder. Default: Basic Mode, no AI keys (npm run eval:local).
// With --live it uses the AI settings in server/.env (npm run eval:live).
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createApp } from "../server/app.js";
import { loadConfig } from "../server/config.js";
const live = process.argv.includes("--live");
const dir = await fs.mkdtemp(path.join(os.tmpdir(), "sqb-eval-"));
const base = live ? loadConfig() : {
  TOKEN_SECRET: "e".repeat(48), IP_HASH_SALT: "f".repeat(48), PORT: 0, NODE_ENV: "test",
  ALLOWED_ORIGIN: "http://localhost:5173", TRUST_PROXY: "false", ALLOW_REGISTRATION: "true",
  APP_EDITION: "rag", WIDGET_ALLOWED_ORIGINS: [], LLM_PROVIDER: "", EMBEDDING_PROVIDER: "",
};
const { app } = await createApp({ ...base, NODE_ENV: "test", ALLOWED_ORIGIN: "http://localhost:5173", DATA_DIR: dir });
const server = app.listen(0, "127.0.0.1");
await new Promise((r) => server.on("listening", r));
process.env.EVAL_URL = `http://127.0.0.1:${server.address().port}`;
try {
  await import("./eval.mjs");
} finally {
  server.close();
  await fs.rm(dir, { recursive: true, force: true });
}
