import { createHash } from "node:crypto";
export const hash = (s) => createHash("sha256").update(s).digest("hex");
export const mask = (s) =>
  s
    .replace(/([\w.+-])[\w.+-]*@([\w.-]+\.[a-z]{2,})/gi, "$1***@$2")
    .replace(/\b(\d{2})\d{6,9}(\d{2})\b/g, "$1******$2");
export function redact(s, secrets = []) {
  let v = String(s);
  for (const key of secrets.filter(Boolean))
    v = v.split(key).join("[REDACTED]");
  return v.replace(/Bearer\s+\S+|sqb_\S+|key=[^\s&]+/gi, "[REDACTED]");
}
export function cleanBody(req, res, next) {
  function bad(o) {
    if (!o || typeof o !== "object") return false;
    return Object.keys(o).some(
      (k) => ["__proto__", "prototype", "constructor"].includes(k) || bad(o[k]),
    );
  }
  if (bad(req.body)) return res.status(400).json({ error: "Invalid request." });
  next();
}
export function originGuard(config) {
  return (req, res, next) => {
    if (
      ["GET", "HEAD", "OPTIONS"].includes(req.method) ||
      req.path.startsWith("/api/v1/")
    )
      return next();
    let origin = req.get("origin");
    if (!origin && req.get("referer")) {
      try {
        origin = new URL(req.get("referer")).origin;
      } catch {}
    }
    const allowed = [
      config.ALLOWED_ORIGIN,
      `http://localhost:${config.PORT}`,
      `http://127.0.0.1:${config.PORT}`,
    ];
    if (
      !allowed.includes(origin) ||
      (!req.is("application/json") &&
        !(req.path === "/api/admin/kb/upload" && req.is("multipart/form-data")))
    )
      return res
        .status(403)
        .json({ error: "Request origin or content type is not allowed." });
    next();
  };
}
