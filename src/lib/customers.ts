import { Prisma } from "@prisma/client";
import { db } from "./db";
import { discountText, issueCoupon } from "./coupons";
import { scheduleAutomation, scheduleBirthday } from "./automation";
import { sendTemplated } from "./messaging";
import { POLICY_VERSION } from "./constants";
import { addDays, appUrl, token } from "./utils";
import { audit } from "./audit";
import { genCode } from "./coupons";

export type RegisterInput = {
  qrId: string; qrCode: string; restaurantId: string; campaignId?: string | null; fullName: string; email: string; phone: string;
  dob: Date; consentEmail: boolean; consentSms: boolean; referralCode?: string; ip: string;
};

export async function registerCustomer(i: RegisterInput) {
  const existing = await db.customer.findFirst({ where: { restaurantId: i.restaurantId, OR: [{ email: i.email }, { phone: i.phone }], deletedAt: null } });
  if (existing) return { existing: true as const, customer: existing };
  const r = await db.restaurant.findUniqueOrThrow({ where: { id: i.restaurantId } });

  const referrer = i.referralCode ? await db.customer.findFirst({ where: { referralCode: i.referralCode, restaurantId: r.id, deletedAt: null } }) : null;
  const selfReferral = referrer && (referrer.email === i.email || referrer.phone === i.phone);

  try {
    const created = await db.$transaction(async (tx) => {
      const customer = await tx.customer.create({ data: {
        restaurantId: r.id, fullName: i.fullName, email: i.email, phone: i.phone, dob: i.dob,
        referralCode: genCode("R", 6), profileToken: token(18), unsubscribeToken: token(18),
        acquisitionSource: referrer && !selfReferral ? "referral" : "qr", qrCodeId: i.qrId, campaignId: i.campaignId ?? undefined,
        referredById: referrer && !selfReferral ? referrer.id : undefined,
        emailConsent: i.consentEmail, smsConsent: i.consentSms,
        consents: { create: [
          { channel: "EMAIL", granted: i.consentEmail, source: `qr:${i.qrCode}`, policyVersion: POLICY_VERSION, ipAddress: i.ip },
          { channel: "SMS", granted: i.consentSms, source: `qr:${i.qrCode}`, policyVersion: POLICY_VERSION, ipAddress: i.ip },
        ] },
        loyaltyAccount: { create: { restaurantId: r.id } },
      } });
      const coupon = await issueCoupon(tx, {
        restaurantId: r.id, customerId: customer.id, type: "PERCENT", source: "WELCOME", title: `${r.welcomePercent}% OFF one appetizer`,
        discountValue: r.welcomePercent, eligibleCategories: r.welcomeCategories, minSpend: Number(r.welcomeMinSpend),
        expiresAt: addDays(new Date(), r.welcomeValidityDays),
      });
      if (referrer && !selfReferral) await tx.referral.create({ data: { restaurantId: r.id, referrerId: referrer.id, referredId: customer.id } });
      return { customer, coupon };
    });

    // Workflow A: welcome message + 7-day reminder + birthday schedule
    await scheduleAutomation({ restaurantId: r.id, customerId: created.customer.id, type: "COUPON_REMINDER", runAt: addDays(new Date(), r.reminderDelayDays), key: `reminder:${created.customer.id}:reg` });
    await scheduleBirthday(created.customer.id);
    await sendTemplated({ restaurant: r, customer: created.customer, key: "WELCOME", vars: {
      coupon_code: created.coupon.code, coupon_url: `${appUrl()}/c/${created.coupon.code}`,
      discount_text: discountText("PERCENT", r.welcomePercent), validity_days: String(r.welcomeValidityDays),
    } }).catch((e) => console.error("welcome send failed", e));
    await audit(r.id, null, "customer.registered", "Customer", created.customer.id, { qr: i.qrCode });
    return { existing: false as const, customer: created.customer, coupon: created.coupon };
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      const again = await db.customer.findFirst({ where: { restaurantId: r.id, OR: [{ email: i.email }, { phone: i.phone }] } });
      if (again) return { existing: true as const, customer: again };
    }
    throw e;
  }
}

export async function setConsent(customerId: string, channel: "EMAIL" | "SMS", granted: boolean, source: string, ip?: string) {
  await db.$transaction([
    db.customer.update({ where: { id: customerId }, data: channel === "EMAIL" ? { emailConsent: granted } : { smsConsent: granted } }),
    db.customerConsent.create({ data: { customerId, channel, granted, source, ipAddress: ip, policyVersion: POLICY_VERSION } }),
  ]);
}

/** GDPR erasure: removes personal data, keeps anonymous financial/ledger rows. */
export async function anonymizeCustomer(restaurantId: string, customerId: string, actorId: string | null, reason: string) {
  const c = await db.customer.findFirst({ where: { id: customerId, restaurantId } });
  if (!c) throw new Error("Customer not found");
  await db.$transaction([
    db.customer.update({ where: { id: c.id }, data: {
      fullName: "Deleted customer", email: `deleted+${c.id}@invalid.local`, phone: null, dob: null, notes: null, tags: [],
      emailConsent: false, smsConsent: false, deletedAt: new Date(), referredById: null,
    } }),
    db.coupon.updateMany({ where: { customerId: c.id, status: "ACTIVE" }, data: { status: "VOID" } }),
    db.scheduledAutomation.deleteMany({ where: { customerId: c.id, status: { in: ["PENDING", "RUNNING"] } } }),
    db.feedback.updateMany({ where: { customerId: c.id }, data: { comment: null } }),
    db.customerConsent.updateMany({ where: { customerId: c.id }, data: { ipAddress: null } }),
  ]);
  await audit(restaurantId, actorId, "customer.erased", "Customer", c.id, { reason });
}

export async function exportCustomerData(restaurantId: string, customerId: string) {
  return db.customer.findFirst({
    where: { id: customerId, restaurantId },
    include: { consents: true, coupons: { include: { redemptions: true } }, visits: true, feedback: true, loyaltyAccount: true, loyaltyTransactions: true, deliveries: true, referralsMade: true, referralReceived: true },
  });
}

/** Retention job: anonymize customers inactive for longer than the restaurant's retention window. */
export async function applyRetention() {
  const restaurants = await db.restaurant.findMany({ select: { id: true, retentionMonths: true } });
  let n = 0;
  for (const r of restaurants) {
    const cutoff = new Date(); cutoff.setMonth(cutoff.getMonth() - r.retentionMonths);
    const stale = await db.customer.findMany({ where: { restaurantId: r.id, deletedAt: null, createdAt: { lt: cutoff }, OR: [{ lastVisitAt: null }, { lastVisitAt: { lt: cutoff } }] }, select: { id: true }, take: 200 });
    for (const c of stale) { await anonymizeCustomer(r.id, c.id, null, "retention-policy"); n++; }
  }
  return n;
}
