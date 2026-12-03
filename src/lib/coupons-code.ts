import { randomBytes } from "crypto";
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // 32 chars, no I/O/0/1
export function genCode(prefix: string, len = 8) {
  let s = ""; for (const b of randomBytes(len)) s += ALPHABET[b % 32];
  return `${prefix}-${s}`;
}
