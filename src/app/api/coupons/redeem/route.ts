import { NextResponse } from "next/server";
import { z } from "zod";
import { apiAuth } from "@/lib/auth";
import { redeemCoupon } from "@/lib/coupons";
import { recordVisit } from "@/lib/visits";
import { rateLimit } from "@/lib/ratelimit";

const body = z.object({ code: z.string().min(4).max(40), amount: z.number().nonnegative(), locationId: z.string().optional(), externalRef: z.string().max(100).optional() });
export async function POST(req: Request) {
  const auth = await apiAuth(req);
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!rateLimit(`redeem:${auth.restaurantId}`, 60, 60_000)) return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  const p = body.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  const r = await redeemCoupon({ restaurantId: auth.restaurantId, code: p.data.code, amount: p.data.amount, staffId: auth.staffId, locationId: p.data.locationId });
  if (!r.ok) return NextResponse.json({ ok: false, reason: r.reason }, { status: 409 });
  await recordVisit({ restaurantId: auth.restaurantId, customerId: r.coupon.customer.id, amount: p.data.amount, source: auth.staffId ? "STAFF" : "POS", locationId: p.data.locationId, staffId: auth.staffId, externalRef: p.data.externalRef ?? `redeem:${r.redemption.id}` });
  return NextResponse.json({ ok: true, redeemedAt: r.redemption.redeemedAt });
}
