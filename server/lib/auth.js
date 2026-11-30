import {
  scrypt as scryptCallback,
  randomBytes,
  createHmac,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";
const scrypt = promisify(scryptCallback);
const common = new Set([
  "password1",
  "password123",
  "admin123",
  "qwerty123",
  "welcome1",
  "abc12345",
  "12345678",
  "123456789",
  "1234567890",
  "11111111",
  "iloveyou",
  "password",
  "qwertyuiop",
  "letmein1",
  "monkey123",
  "dragon123",
  "football1",
  "baseball1",
  "trustno1",
  "sunshine1",
]);
export const passwordValid = (p) =>
  p.length >= 8 &&
  p.length <= 128 &&
  /[a-z]/i.test(p) &&
  /\d/.test(p) &&
  !common.has(p.toLowerCase());
export async function hashPassword(p, salt = randomBytes(16).toString("hex")) {
  return {
    salt,
    password_hash: (
      await scrypt(p, salt, 64, { N: 16384, r: 8, p: 1 })
    ).toString("hex"),
  };
}
export async function checkPassword(p, user) {
  const a = Buffer.from(
      (await hashPassword(p, user.salt)).password_hash,
      "hex",
    ),
    b = Buffer.from(user.password_hash, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}
export function sign(user, secret) {
  const now = Math.floor(Date.now() / 1000);
  const p = Buffer.from(
    JSON.stringify({
      sub: user.id,
      role: user.role,
      iat: now,
      exp: now + 28800,
      ver: user.token_version,
    }),
  ).toString("base64url");
  return p + "." + createHmac("sha256", secret).update(p).digest("base64url");
}
export function verify(token, secret) {
  try {
    const [p, s, ...rest] = token.split(".");
    if (rest.length) return null;
    const a = Buffer.from(s, "base64url"),
      b = createHmac("sha256", secret).update(p).digest();
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
    const v = JSON.parse(Buffer.from(p, "base64url"));
    return Number.isFinite(v.exp) &&
      v.exp > Date.now() / 1000 &&
      Number.isFinite(v.iat) &&
      v.iat <= Date.now() / 1000
      ? v
      : null;
  } catch {
    return null;
  }
}
