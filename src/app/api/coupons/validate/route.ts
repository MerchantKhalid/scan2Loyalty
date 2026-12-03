import { NextResponse } from "next/server";
import { z } from "zod";
import { apiAuth } from "@/lib/auth";
import { validateCoupon } from "@/lib/coupons";
import { rateLimit } from "@/lib/ratelimit";

const body = z.object({ code: z.string().min(4).max(40), amount: z.number().nonnegative().optional() });
export async function POST(req: Request) {
  const auth = await apiAuth(req);
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!rateLimit(`validate:${auth.restaurantId}`, 120, 60_000)) return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  const p = body.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  const v = await validateCoupon(auth.restaurantId, p.data.code, p.data.amount);
  if (!v.valid) return NextResponse.json({ valid: false, reason: v.reason });
  const c = v.coupon;
  return NextResponse.json({ valid: true, coupon: { code: c.code, type: c.type, title: c.title, discountValue: Number(c.discountValue), eligibleCategories: c.eligibleCategories, minSpend: Number(c.minSpend), expiresAt: c.expiresAt, customer: c.customer.fullName } });
}
