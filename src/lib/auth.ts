import { SignJWT, jwtVerify } from "jose";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import type { Role } from "@prisma/client";
import { db } from "./db";

export const SESSION_COOKIE = "s2l_session";
const secret = () => new TextEncoder().encode(process.env.AUTH_SECRET ?? "");

export async function createSession(userId: string) {
  const t = await new SignJWT({}).setSubject(userId).setProtectedHeader({ alg: "HS256" }).setExpirationTime("7d").sign(secret());
  cookies().set(SESSION_COOKIE, t, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 7 * 86400 });
}
export function destroySession() { cookies().delete(SESSION_COOKIE); }

export async function getSession() {
  const t = cookies().get(SESSION_COOKIE)?.value;
  if (!t) return null;
  try {
    const { payload } = await jwtVerify(t, secret());
    const m = await db.staffMember.findFirst({ where: { userId: payload.sub! }, include: { restaurant: true, user: true }, orderBy: { createdAt: "asc" } });
    if (!m) return null;
    return { user: m.user, restaurant: m.restaurant, role: m.role, staffId: m.id };
  } catch { return null; }
}

export async function requireSession(roles?: Role[]) {
  const s = await getSession();
  if (!s) redirect("/login");
  if (roles && !roles.includes(s.role)) redirect("/dashboard?denied=1");
  return s;
}

/** Auth for API routes: restaurant API key (POS integrations) or staff session cookie. */
export async function apiAuth(req: Request) {
  const key = req.headers.get("x-api-key");
  if (key) {
    const r = await db.restaurant.findUnique({ where: { apiKey: key }, select: { id: true } });
    return r ? { restaurantId: r.id, staffId: undefined as string | undefined } : null;
  }
  const s = await getSession();
  return s ? { restaurantId: s.restaurant.id, staffId: s.staffId as string | undefined } : null;
}

export function clientIp() {
  const h = headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
}
export const MANAGERS: Role[] = ["OWNER", "ADMIN", "MANAGER"];
export const ADMINS: Role[] = ["OWNER", "ADMIN"];
