import { Prisma, type CouponSource, type CouponType, type PrismaClient } from "@prisma/client";
import { db } from "./db";
import { audit } from "./audit";
import { eur } from "./utils";
import { genCode } from "./coupons-code";
export { genCode };

type Client = PrismaClient | Prisma.TransactionClient;
const PREFIX: Record<CouponSource, string> = { WELCOME: "WLC", BIRTHDAY: "BDY", REFERRAL: "REF", LOYALTY: "LYL", CAMPAIGN: "CMP", MANUAL: "CPN" };

export function discountText(type: CouponType, value: unknown) {
  switch (type) {
    case "PERCENT": return `${Number(value)}% OFF`;
    case "FIXED": return `${eur(value)} OFF`;
    case "FREE_APPETIZER": return "a FREE appetizer";
    case "FREE_DESSERT": return "a FREE dessert";
    case "BOGO": return "BUY ONE GET ONE FREE";
  }
}

export type IssueInput = {
  restaurantId: string; customerId: string; type: CouponType; source: CouponSource; title: string;
  discountValue?: number; eligibleCategories?: string[]; minSpend?: number; startsAt?: Date; expiresAt: Date;
  campaignId?: string; birthdayYear?: number; maxRedemptions?: number;
};
export async function issueCoupon(client: Client, i: IssueInput) {
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      return await client.coupon.create({ data: {
        restaurantId: i.restaurantId, customerId: i.customerId, type: i.type, source: i.source, title: i.title,
        code: genCode(PREFIX[i.source]), discountValue: i.discountValue ?? 0, eligibleCategories: i.eligibleCategories ?? [],
        minSpend: i.minSpend ?? 0, startsAt: i.startsAt ?? new Date(), expiresAt: i.expiresAt, campaignId: i.campaignId,
        birthdayYear: i.birthdayYear, maxRedemptions: i.maxRedemptions ?? 1,
      } });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002" && String(e.meta?.target).includes("code")) continue;
      throw e;
    }
  }
  throw new Error("Could not generate a unique coupon code");
}

export type Validation =
  | { valid: true; coupon: Awaited<ReturnType<typeof findCoupon>> & object }
  | { valid: false; reason: string };

async function findCoupon(restaurantId: string, code: string) {
  return db.coupon.findFirst({ where: { code: code.trim().toUpperCase(), restaurantId }, include: { customer: { select: { id: true, fullName: true, deletedAt: true } } } });
}

export async function validateCoupon(restaurantId: string, code: string, amount?: number): Promise<Validation> {
  const c = await findCoupon(restaurantId, code);
  const now = new Date();
  if (!c || c.customer.deletedAt) return { valid: false, reason: "Coupon not found" };
  if (c.status === "VOID") return { valid: false, reason: "Coupon is void" };
  if (c.status === "REDEEMED" || c.redemptionCount >= c.maxRedemptions) return { valid: false, reason: "Coupon already redeemed" };
  if (c.startsAt > now) return { valid: false, reason: "Coupon is not valid yet" };
  if (c.expiresAt < now) return { valid: false, reason: "Coupon has expired" };
  if (amount !== undefined && amount < Number(c.minSpend)) return { valid: false, reason: `Minimum spend is ${eur(c.minSpend)}` };
  return { valid: true, coupon: c };
}

/**
 * Atomic redemption: a single conditional UPDATE guarantees that two concurrent requests can never
 * both succeed (the second sees redemptionCount already incremented and matches 0 rows).
 */
export async function redeemCoupon(p: { restaurantId: string; code: string; amount: number; staffId?: string; locationId?: string }) {
  const v = await validateCoupon(p.restaurantId, p.code, p.amount);
  if (!v.valid) return { ok: false as const, reason: v.reason };
  const c = v.coupon;
  const now = new Date();
  try {
    const redemption = await db.$transaction(async (tx) => {
      const upd = await tx.coupon.updateMany({
        where: { id: c.id, restaurantId: p.restaurantId, status: "ACTIVE", startsAt: { lte: now }, expiresAt: { gte: now }, redemptionCount: { lt: c.maxRedemptions } },
        data: { redemptionCount: { increment: 1 } },
      });
      if (upd.count !== 1) throw new Error("ALREADY_REDEEMED");
      const fresh = await tx.coupon.findUniqueOrThrow({ where: { id: c.id } });
      if (fresh.redemptionCount >= fresh.maxRedemptions) await tx.coupon.update({ where: { id: c.id }, data: { status: "REDEEMED" } });
      return tx.couponRedemption.create({ data: { couponId: c.id, restaurantId: p.restaurantId, staffId: p.staffId, locationId: p.locationId, amount: p.amount } });
    }, { isolationLevel: "Serializable" });
    await audit(p.restaurantId, p.staffId ?? null, "coupon.redeemed", "Coupon", c.id, { amount: p.amount });
    return { ok: true as const, coupon: c, redemption };
  } catch (e) {
    if (e instanceof Error && e.message === "ALREADY_REDEEMED") return { ok: false as const, reason: "Coupon already redeemed" };
    throw e;
  }
}
