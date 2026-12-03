import { NextResponse } from "next/server";
import { z } from "zod";
import { apiAuth } from "@/lib/auth";
import { db } from "@/lib/db";
import { recordVisit } from "@/lib/visits";
import { normalizePhone } from "@/lib/utils";
import { rateLimit } from "@/lib/ratelimit";

// POS / future-API integration endpoint. Auth: header `x-api-key: <restaurant api key>`.
const body = z.object({
  customerId: z.string().optional(), email: z.string().email().optional(), phone: z.string().optional(),
  amount: z.number().nonnegative(), externalRef: z.string().max(100).optional(), locationId: z.string().optional(), visitedAt: z.string().datetime().optional(),
});
export async function POST(req: Request) {
  const auth = await apiAuth(req);
  if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!rateLimit(`visit:${auth.restaurantId}`, 300, 60_000)) return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  const p = body.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: "Invalid body", issues: p.error.issues }, { status: 400 });
  const d = p.data;
  const phone = d.phone ? normalizePhone(d.phone) : null;
  const customer = await db.customer.findFirst({ where: { restaurantId: auth.restaurantId, deletedAt: null, OR: [d.customerId ? { id: d.customerId } : {}, d.email ? { email: d.email.toLowerCase() } : {}, phone ? { phone } : {}].filter((x) => Object.keys(x).length) } });
  if (!customer) return NextResponse.json({ error: "Customer not found" }, { status: 404 });
  const r = await recordVisit({ restaurantId: auth.restaurantId, customerId: customer.id, amount: d.amount, source: auth.staffId ? "STAFF" : "POS", externalRef: d.externalRef, locationId: d.locationId, staffId: auth.staffId, visitedAt: d.visitedAt ? new Date(d.visitedAt) : undefined });
  return NextResponse.json({ ok: true, visitId: r.visit.id, duplicate: r.duplicate });
}
