import { Prisma, type Campaign, type Channel } from "@prisma/client";
import { db } from "./db";
import { discountText, issueCoupon } from "./coupons";
import { sendTemplated } from "./messaging";
import { addDays, appUrl, startOfLocalDay, token } from "./utils";

export type Segment =
  | { type: "ALL" } | { type: "INACTIVE"; days: number } | { type: "HIGH_VALUE"; minSpend: number }
  | { type: "BIRTHDAY_MONTH" } | { type: "LOYALTY_LEVEL"; minPoints: number } | { type: "NEW"; days: number } | { type: "REFERRERS" };

export const SEGMENT_LABEL: Record<Segment["type"], string> = {
  ALL: "All opted-in customers", INACTIVE: "Haven't visited in N days (30/60/90)", HIGH_VALUE: "High-value (total spend ≥ €)",
  BIRTHDAY_MONTH: "Birthday this month", LOYALTY_LEVEL: "Loyalty level (lifetime points ≥)", NEW: "New customers (last N days)", REFERRERS: "Customers who referred friends",
};

export async function resolveAudience(restaurantId: string, segment: Segment, channel: Channel, tz: string) {
  const now = new Date();
  const where: Prisma.CustomerWhereInput = { restaurantId, deletedAt: null, ...(channel === "EMAIL" ? { emailConsent: true, email: { not: "" } } : { smsConsent: true, phone: { not: null } }) };
  switch (segment.type) {
    case "INACTIVE": { const cut = addDays(now, -segment.days); where.OR = [{ lastVisitAt: { lt: cut } }, { lastVisitAt: null, createdAt: { lt: cut } }]; break; }
    case "HIGH_VALUE": where.totalSpent = { gte: segment.minSpend }; break;
    case "LOYALTY_LEVEL": where.loyaltyAccount = { lifetime: { gte: segment.minPoints } }; break;
    case "NEW": where.createdAt = { gte: addDays(now, -segment.days) }; break;
    case "REFERRERS": where.referralsMade = { some: {} }; break;
    case "BIRTHDAY_MONTH": {
      const month = Number(new Intl.DateTimeFormat("en-US", { timeZone: tz, month: "numeric" }).format(now));
      const ids = await db.$queryRaw<{ id: string }[]>(Prisma.sql`SELECT id FROM "Customer" WHERE "restaurantId" = ${restaurantId} AND EXTRACT(MONTH FROM dob) = ${month}`);
      where.id = { in: ids.map((x) => x.id) };
      break;
    }
  }
  return db.customer.findMany({ where, select: { id: true } });
}

export const channelsOf = (c: Campaign): Channel[] => (c.channel === "BOTH" ? ["EMAIL", "SMS"] : [c.channel]);

/** Phase 1: freeze the audience & queue deliveries (idempotent: skipDuplicates). */
export async function prepareCampaign(campaignId: string) {
  const c = await db.campaign.findUniqueOrThrow({ where: { id: campaignId }, include: { restaurant: true } });
  for (const ch of channelsOf(c)) {
    const people = await resolveAudience(c.restaurantId, c.segment as Segment, ch, c.restaurant.timezone);
    await db.campaignAudience.createMany({ data: people.map((p) => ({ campaignId, customerId: p.id })), skipDuplicates: true });
    await db.campaignDelivery.createMany({ data: people.map((p) => ({ campaignId, customerId: p.id, channel: ch, trackingToken: token(14) })), skipDuplicates: true });
  }
}

/** Claim a SCHEDULED campaign. Returns false if someone else already did. */
export async function startCampaign(campaignId: string) {
  const r = await db.campaign.updateMany({ where: { id: campaignId, status: "SCHEDULED" }, data: { status: "SENDING", startedAt: new Date() } });
  if (r.count === 1) await prepareCampaign(campaignId);
  return r.count === 1;
}

/** Phase 2: send a batch of QUEUED deliveries. Returns remaining count. Resumable & idempotent. */
export async function sendCampaignBatch(campaignId: string, batch = 50) {
  const c = await db.campaign.findUniqueOrThrow({ where: { id: campaignId }, include: { restaurant: true } });
  const queue = await db.campaignDelivery.findMany({ where: { campaignId, status: "QUEUED" }, take: batch, include: { customer: true } });
  for (const d of queue) {
    const claim = await db.campaignDelivery.updateMany({ where: { id: d.id, status: "QUEUED" }, data: { status: "SKIPPED" } }); // optimistic claim
    if (claim.count !== 1) continue;
    const vars: Record<string, string> = { ordering_link: `${appUrl()}/api/track/${d.trackingToken}` };
    try {
      if (c.couponPercent) {
        let cp = await db.coupon.findFirst({ where: { campaignId, customerId: d.customerId } });
        cp ??= await issueCoupon(db, { restaurantId: c.restaurantId, customerId: d.customerId, type: "PERCENT", source: "CAMPAIGN", title: `${c.name} – ${c.couponPercent}% OFF`, discountValue: c.couponPercent, expiresAt: addDays(new Date(), c.couponValidityDays), campaignId });
        vars.coupon_code = cp.code; vars.coupon_url = `${appUrl()}/c/${cp.code}`; vars.discount_text = discountText("PERCENT", c.couponPercent);
      }
      const res = await sendTemplated({ restaurant: c.restaurant, customer: d.customer, body: c.body, subject: c.subject ?? c.name, vars, channels: [d.channel] });
      const r = res[0];
      await db.campaignDelivery.update({ where: { id: d.id }, data: !r ? { status: "SKIPPED", error: "No consent / no contact at send time" } : r.status === "SENT" ? { status: "SENT", providerId: r.providerId, sentAt: new Date() } : { status: "FAILED", error: r.error } });
    } catch (e) {
      await db.campaignDelivery.update({ where: { id: d.id }, data: { status: "FAILED", error: e instanceof Error ? e.message : String(e) } });
    }
  }
  const remaining = await db.campaignDelivery.count({ where: { campaignId, status: "QUEUED" } });
  if (remaining === 0) await db.campaign.updateMany({ where: { id: campaignId, status: "SENDING" }, data: { status: "COMPLETED", completedAt: new Date() } });
  return remaining;
}

/** Revenue/conversion attribution: visits within 7 days after a delivery was sent to that customer. */
export async function attribution(restaurantId: string, opts: { campaignId?: string; since?: Date } = {}) {
  const rows = await db.$queryRaw<{ revenue: Prisma.Decimal | null; converted: number }[]>(Prisma.sql`
    SELECT COALESCE(SUM(v.amount),0) AS revenue, COUNT(DISTINCT v."customerId")::int AS converted
    FROM "Visit" v
    JOIN "CampaignDelivery" d ON d."customerId" = v."customerId"
    JOIN "Campaign" c ON c.id = d."campaignId"
    WHERE c."restaurantId" = ${restaurantId} AND d.status = 'SENT'
      AND v."visitedAt" >= d."sentAt" AND v."visitedAt" < d."sentAt" + interval '7 days'
      ${opts.campaignId ? Prisma.sql`AND c.id = ${opts.campaignId}` : Prisma.empty}
      ${opts.since ? Prisma.sql`AND d."sentAt" >= ${opts.since}` : Prisma.empty}`);
  return { revenue: Number(rows[0]?.revenue ?? 0), converted: rows[0]?.converted ?? 0 };
}

export async function campaignStats(restaurantId: string, campaignId: string) {
  const g = await db.campaignDelivery.groupBy({ by: ["status"], where: { campaignId, campaign: { restaurantId } }, _count: true });
  const n = (s: string) => g.find((x) => x.status === s)?._count ?? 0;
  const clicks = await db.campaignDelivery.count({ where: { campaignId, clickedAt: { not: null } } });
  const [issued, redeemed] = await Promise.all([
    db.coupon.count({ where: { campaignId } }),
    db.coupon.count({ where: { campaignId, redemptionCount: { gt: 0 } } }),
  ]);
  const a = await attribution(restaurantId, { campaignId });
  return { queued: n("QUEUED"), sent: n("SENT"), failed: n("FAILED"), skipped: n("SKIPPED"), clicks, issued, redeemed, ...a };
}

export { startOfLocalDay };
