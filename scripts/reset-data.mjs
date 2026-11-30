import fs from "node:fs/promises";
import { loadConfig } from "../server/config.js";
if (!process.argv.includes("--confirm")) {
  console.log(
    "This deletes this installation’s catalog, accounts, logs and backups. Stop the server, then run npm run reset-data -- --confirm.",
  );
  process.exit(1);
}
await fs.rm(loadConfig().DATA_DIR, { recursive: true, force: true });
console.log("Local data removed. Restart to load samples.");
