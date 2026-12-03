import type { VisitSource } from "@prisma/client";
import { db } from "./db";
import { addLedger } from "./loyalty";
import { discountText, issueCoupon } from "./coupons";
import { scheduleAutomation } from "./automation";
import { sendTemplated } from "./messaging";
import { addDays, appUrl, token } from "./utils";

/**
 * Confirms a visit: records it, awards loyalty points (ledger), qualifies referrals, and schedules
 * the feedback message + coupon reminder. Idempotent when `externalRef` is supplied (POS retries).
 */
export async function recordVisit(p: {
  restaurantId: string; customerId: string; amount: number; source: VisitSource; locationId?: string;
  staffId?: string; externalRef?: string; visitedAt?: Date;
}) {
  const r = await db.restaurant.findUniqueOrThrow({ where: { id: p.restaurantId } });
  const visitedAt = p.visitedAt ?? new Date();
  const out = await db.$transaction(async (tx) => {
    if (p.externalRef) {
      const dup = await tx.visit.findUnique({ where: { restaurantId_externalRef: { restaurantId: p.restaurantId, externalRef: p.externalRef } } });
      if (dup) return { duplicate: true as const, visit: dup };
    }
    const customer = await tx.customer.findFirst({ where: { id: p.customerId, restaurantId: p.restaurantId, deletedAt: null } });
    if (!customer) throw new Error("Customer not found");
    const visit = await tx.visit.create({ data: { restaurantId: p.restaurantId, customerId: customer.id, amount: p.amount, source: p.source, locationId: p.locationId, staffId: p.staffId, externalRef: p.externalRef, visitedAt } });
    await tx.customer.update({ where: { id: customer.id }, data: { visitCount: { increment: 1 }, totalSpent: { increment: p.amount }, lastVisitAt: visitedAt } });

    const expiresAt = r.pointsExpiryMonths ? new Date(visitedAt.getFullYear(), visitedAt.getMonth() + r.pointsExpiryMonths, visitedAt.getDate()) : undefined;
    const pts = Math.floor(p.amount * Number(r.pointsPerEuro));
    if (pts > 0) await addLedger(tx, { restaurantId: r.id, customerId: customer.id, type: "EARN", points: pts, key: `visit:${visit.id}`, visitId: visit.id, note: "Points for visit", expiresAt });
    if (customer.visitCount === 0 && r.firstVisitBonusPoints > 0)
      await addLedger(tx, { restaurantId: r.id, customerId: customer.id, type: "BONUS", points: r.firstVisitBonusPoints, key: `firstvisit:${customer.id}`, note: "First visit bonus", expiresAt });

    const feedback = await tx.feedback.create({ data: { restaurantId: r.id, customerId: customer.id, visitId: visit.id, token: token(18) } });

    // Referral: finalize only after a qualifying purchase; atomic status flip prevents double rewards
    let reward: null | { referrerId: string; referredId: string; referrerCoupon: { code: string }; referredCoupon: { code: string } } = null;
    const ref = await tx.referral.findUnique({ where: { referredId: customer.id } });
    if (ref && ref.status === "PENDING" && p.amount >= Number(r.referralMinSpend)) {
      const flip = await tx.referral.updateMany({ where: { id: ref.id, status: "PENDING" }, data: { status: "REWARDED", qualifyingVisitId: visit.id, rewardedAt: new Date() } });
      if (flip.count === 1) {
        const mk = (customerId: string, pct: number) => issueCoupon(tx, { restaurantId: r.id, customerId, type: "PERCENT", source: "REFERRAL", title: `Referral reward ${pct}% OFF`, discountValue: pct, expiresAt: addDays(new Date(), r.referralCouponValidityDays) });
        const [referrerCoupon, referredCoupon] = [await mk(ref.referrerId, r.referralReferrerPercent), await mk(customer.id, r.referralReferredPercent)];
        if (r.referralBonusPoints > 0) await addLedger(tx, { restaurantId: r.id, customerId: ref.referrerId, type: "BONUS", points: r.referralBonusPoints, key: `referral:${ref.id}`, note: "Referral bonus" });
        reward = { referrerId: ref.referrerId, referredId: customer.id, referrerCoupon, referredCoupon };
      }
    }
    return { duplicate: false as const, visit, customer, feedback, reward };
  });
  if (out.duplicate) return out;

  await scheduleAutomation({ restaurantId: r.id, customerId: out.customer.id, type: "FEEDBACK_REQUEST", runAt: new Date(visitedAt.getTime() + r.feedbackDelayHours * 3_600_000), key: `feedback:${out.visit.id}`, payload: { feedbackId: out.feedback.id } });
  await scheduleAutomation({ restaurantId: r.id, customerId: out.customer.id, type: "COUPON_REMINDER", runAt: addDays(visitedAt, r.reminderDelayDays), key: `reminder:${out.customer.id}:${out.visit.id}` });

  if (out.reward) {
    const rw = out.reward;
    const notify = async (customerId: string, code: string, pct: number) => {
      const c = await db.customer.findUnique({ where: { id: customerId } });
      if (c) await sendTemplated({ restaurant: r, customer: c, key: "REFERRAL_REWARD", vars: { coupon_code: code, coupon_url: `${appUrl()}/c/${code}`, discount_text: discountText("PERCENT", pct) } }).catch(() => {});
    };
    await notify(rw.referrerId, rw.referrerCoupon.code, r.referralReferrerPercent);
    await notify(rw.referredId, rw.referredCoupon.code, r.referralReferredPercent);
  }
  return out;
}
