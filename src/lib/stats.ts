import { Prisma, type Restaurant } from "@prisma/client";
import { db } from "./db";
import { attribution } from "./campaigns";
import { addDays, eur, startOfLocalDay } from "./utils";

async function series(table: string, col: string, rid: string, tz: string, since: Date) {
  const rows = await db.$queryRaw<{ d: string; c: number }[]>(Prisma.sql`
    SELECT to_char(date_trunc('day', ("${Prisma.raw(col)}" AT TIME ZONE 'UTC') AT TIME ZONE ${tz}), 'YYYY-MM-DD') AS d, count(*)::int AS c
    FROM ${Prisma.raw(`"${table}"`)} WHERE "restaurantId" = ${rid} AND "${Prisma.raw(col)}" >= ${since} GROUP BY 1 ORDER BY 1`);
  return new Map(rows.map((r) => [r.d, r.c]));
}

export async function overviewStats(r: Restaurant, days: number) {
  const now = new Date(), since = addDays(now, -days), today = startOfLocalDay(now, r.timezone), week = startOfLocalDay(now, r.timezone, -6);
  const rid = r.id;
  const [total, newToday, newWeek, returning, withVisit, firstTime, issued, redeemed, bdayIssued, points, referrals, delivSent, delivAll, attr, delivered] = await Promise.all([
    db.customer.count({ where: { restaurantId: rid, deletedAt: null } }),
    db.customer.count({ where: { restaurantId: rid, createdAt: { gte: today } } }),
    db.customer.count({ where: { restaurantId: rid, createdAt: { gte: week } } }),
    db.customer.count({ where: { restaurantId: rid, deletedAt: null, visitCount: { gte: 2 } } }),
    db.customer.count({ where: { restaurantId: rid, deletedAt: null, visitCount: { gte: 1 } } }),
    db.customer.count({ where: { restaurantId: rid, deletedAt: null, visitCount: 1 } }),
    db.coupon.count({ where: { restaurantId: rid, createdAt: { gte: since } } }),
    db.couponRedemption.count({ where: { restaurantId: rid, redeemedAt: { gte: since } } }),
    db.coupon.count({ where: { restaurantId: rid, source: "BIRTHDAY", createdAt: { gte: since } } }),
    db.loyaltyTransaction.aggregate({ where: { restaurantId: rid, type: { in: ["EARN", "BONUS"] }, createdAt: { gte: since } }, _sum: { points: true } }),
    db.referral.count({ where: { restaurantId: rid, createdAt: { gte: since } } }),
    db.campaignDelivery.count({ where: { campaign: { restaurantId: rid }, status: "SENT", createdAt: { gte: since } } }),
    db.campaignDelivery.count({ where: { campaign: { restaurantId: rid }, status: { in: ["SENT", "FAILED"] }, createdAt: { gte: since } } }),
    attribution(rid, { since }),
    db.campaignDelivery.groupBy({ by: ["customerId"], where: { campaign: { restaurantId: rid }, status: "SENT", sentAt: { gte: since } } }),
  ]);
  const pct = (a: number, b: number) => (b ? `${((a / b) * 100).toFixed(1)}%` : "—");
  const kpis = [
    { label: "Total customers", value: String(total) },
    { label: "New today", value: String(newToday) },
    { label: "New this week", value: String(newWeek) },
    { label: "Returning customers", value: String(returning) },
    { label: "Retention rate", value: pct(returning, withVisit) },
    { label: "First-time vs returning", value: `${firstTime} / ${returning}` },
    { label: "Coupons issued", value: String(issued) },
    { label: "Coupons redeemed", value: String(redeemed) },
    { label: "Redemption rate", value: pct(redeemed, issued) },
    { label: "Birthday rewards issued", value: String(bdayIssued) },
    { label: "Loyalty points distributed", value: String(points._sum.points ?? 0) },
    { label: "Referrals generated", value: String(referrals) },
    { label: "Campaign delivery rate", value: pct(delivSent, delivAll) },
    { label: "Campaign conversion rate", value: pct(attr.converted, delivered.length) },
    { label: "Revenue from campaigns", value: eur(attr.revenue, r.currency) },
  ];
  const [reg, cIssued, cRedeemed] = await Promise.all([
    series("Customer", "createdAt", rid, r.timezone, since), series("Coupon", "createdAt", rid, r.timezone, since), series("CouponRedemption", "redeemedAt", rid, r.timezone, since),
  ]);
  const chart = Array.from({ length: days }, (_, i) => {
    const d = new Intl.DateTimeFormat("en-CA", { timeZone: r.timezone }).format(addDays(since, i + 1));
    return { day: d.slice(5), registrations: reg.get(d) ?? 0, issued: cIssued.get(d) ?? 0, redeemed: cRedeemed.get(d) ?? 0 };
  });
  return { kpis, chart };
}
