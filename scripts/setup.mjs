import fs from "node:fs/promises";
import { randomBytes } from "node:crypto";
try {
  await fs.access("server/.env");
  console.log("Existing server/.env kept.");
} catch {
  let env = await fs.readFile("server/.env.example", "utf8");
  env = env
    .replace("TOKEN_SECRET=", "TOKEN_SECRET=" + randomBytes(48).toString("hex"))
    .replace(
      "IP_HASH_SALT=",
      "IP_HASH_SALT=" + randomBytes(48).toString("hex"),
    );
  await fs.writeFile("server/.env", env, { mode: 0o600 });
  console.log(
    "Created local server/.env with unique secrets. AI credentials are optional. Register the first owner in the Admin tab.",
  );
}
