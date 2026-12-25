import { argon2idAsync } from "@noble/hashes/argon2.js";
import { timingSafeEqual } from "node:crypto";

// For future app-managed secrets only. Supabase continues to own account passwords.
const OPTIONS = { t: 3, m: 19456, p: 1, dkLen: 32 };
export async function hashSecret(secret: string) {
  if (!secret || secret.length > 1024) throw new Error("Invalid secret length");
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await argon2idAsync(secret, salt, OPTIONS);
  return `argon2id:v1:${Buffer.from(salt).toString("base64")}:${Buffer.from(hash).toString("base64")}`;
}
export async function verifySecret(secret: string, stored: string) {
  if (!secret || secret.length > 1024) return false;
  const [kind, version, salt64, hash64] = stored.split(":");
  if (kind !== "argon2id" || version !== "v1" || !salt64 || !hash64) return false;
  const salt = Buffer.from(salt64, "base64"), expected = Buffer.from(hash64, "base64");
  if (salt.length !== 16 || expected.length !== 32) return false;
  const actual = await argon2idAsync(secret, Uint8Array.from(salt), OPTIONS);
  return timingSafeEqual(actual, expected);
}
