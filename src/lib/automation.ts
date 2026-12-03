import { Prisma, type AutomationType, type ScheduledAutomation } from "@prisma/client";
import { db } from "./db";
import { discountText, issueCoupon } from "./coupons";
import { sendTemplated } from "./messaging";
import { addDays, appUrl, nextBirthday, zonedToUtc } from "./utils";

export async function scheduleAutomation(p: { restaurantId: string; customerId: string; type: AutomationType; runAt: Date; key: string; payload?: Prisma.InputJsonValue }) {
  try {
    return await db.scheduledAutomation.create({ data: { restaurantId: p.restaurantId, customerId: p.customerId, type: p.type, runAt: p.runAt, idempotencyKey: p.key, payload: p.payload } });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return null; // already scheduled (idempotent)
    throw e;
  }
}

/** Schedules the next birthday's advance + day-of messages (timezone-aware, 10:00 restaurant time). */
export async function scheduleBirthday(customerId: string) {
  const c = await db.customer.findUnique({ where: { id: customerId }, include: { restaurant: true } });
  if (!c || c.deletedAt || !c.dob) return;
  const r = c.restaurant, now = new Date();
  const nb = nextBirthday(c.dob, now, r.timezone);
  const advDate = new Date(Date.UTC(nb.year, nb.month - 1, nb.day - r.birthdayAdvanceDays));
  let advAt = zonedToUtc(advDate.getUTCFullYear(), advDate.getUTCMonth() + 1, advDate.getUTCDate(), 10, r.timezone);
  if (advAt < now) advAt = now;
  await scheduleAutomation({ restaurantId: r.id, customerId, type: "BIRTHDAY_ADVANCE", runAt: advAt, key: `bday-adv:${customerId}:${nb.year}`, payload: { year: nb.year } });
  await scheduleAutomation({ restaurantId: r.id, customerId, type: "BIRTHDAY_DAY", runAt: nb.at, key: `bday-day:${customerId}:${nb.year}`, payload: { year: nb.year } });
}

async function birthdayCoupon(customerId: string, year: number) {
  const c = await db.customer.findUniqueOrThrow({ where: { id: customerId }, include: { restaurant: true } });
  const existing = await db.coupon.findFirst({ where: { customerId, source: "BIRTHDAY", birthdayYear: year } });
  if (existing) return existing;
  const nb = nextBirthday(c.dob!, new Date(year, 0, 1), c.restaurant.timezone);
  try {
    return await issueCoupon(db, {
      restaurantId: c.restaurantId, customerId, type: "FREE_DESSERT", source: "BIRTHDAY", title: "Birthday FREE dessert",
      eligibleCategories: ["Desserts"], expiresAt: addDays(nb.at, c.restaurant.birthdayValidityDays), birthdayYear: year,
    });
  } catch (e) { // lost a race with the unique (customer, source, year) constraint
    const again = await db.coupon.findFirst({ where: { customerId, source: "BIRTHDAY", birthdayYear: year } });
    if (again) return again;
    throw e;
  }
}

type Outcome = "COMPLETED" | "SKIPPED";
const handlers: Record<AutomationType, (a: ScheduledAutomation) => Promise<Outcome>> = {
  async FEEDBACK_REQUEST(a) {
    const c = await db.customer.findUnique({ where: { id: a.customerId }, include: { restaurant: true } });
    const fb = await db.feedback.findUnique({ where: { id: (a.payload as { feedbackId: string }).feedbackId } });
    if (!c || c.deletedAt || !fb || fb.submittedAt) return "SKIPPED";
    const res = await sendTemplated({ restaurant: c.restaurant, customer: c, key: "FEEDBACK", vars: { feedback_link: `${appUrl()}/f/${fb.token}` } });
    if (res.some((r) => r.status === "FAILED")) throw new Error(res.find((r) => r.error)?.error);
    return res.length ? "COMPLETED" : "SKIPPED";
  },
  async COUPON_REMINDER(a) {
    const c = await db.customer.findUnique({ where: { id: a.customerId }, include: { restaurant: true } });
    if (!c || c.deletedAt) return "SKIPPED";
    const coupon = await db.coupon.findFirst({ where: { customerId: c.id, source: "WELCOME", status: "ACTIVE", reminderSentAt: null, expiresAt: { gt: new Date() } } });
    if (!coupon) return "SKIPPED"; // redeemed, expired or already reminded -> no reminder
    const res = await sendTemplated({ restaurant: c.restaurant, customer: c, key: "REMINDER", vars: { coupon_code: coupon.code, coupon_url: `${appUrl()}/c/${coupon.code}` } });
    if (res.some((r) => r.status === "FAILED")) throw new Error(res.find((r) => r.error)?.error);
    if (!res.length) return "SKIPPED";
    await db.coupon.update({ where: { id: coupon.id }, data: { reminderSentAt: new Date() } });
    return "COMPLETED";
  },
  async BIRTHDAY_ADVANCE(a) {
    const year = (a.payload as { year: number }).year;
    const c = await db.customer.findUnique({ where: { id: a.customerId }, include: { restaurant: true } });
    if (!c || c.deletedAt || !c.dob) return "SKIPPED";
    const coupon = await birthdayCoupon(c.id, year);
    const res = await sendTemplated({ restaurant: c.restaurant, customer: c, key: "BIRTHDAY_ADVANCE", vars: { coupon_code: coupon.code, coupon_url: `${appUrl()}/c/${coupon.code}` } });
    if (res.some((r) => r.status === "FAILED")) throw new Error(res.find((r) => r.error)?.error);
    return res.length ? "COMPLETED" : "SKIPPED";
  },
  async BIRTHDAY_DAY(a) {
    const year = (a.payload as { year: number }).year;
    const c = await db.customer.findUnique({ where: { id: a.customerId }, include: { restaurant: true } });
    if (!c || c.deletedAt || !c.dob) return "SKIPPED";
    await scheduleBirthday(c.id); // annual re-scheduling: next year's pair
    const coupon = await birthdayCoupon(c.id, year);
    const res = await sendTemplated({ restaurant: c.restaurant, customer: c, key: "BIRTHDAY_DAY", vars: { coupon_code: coupon.code, coupon_url: `${appUrl()}/c/${coupon.code}` } });
    if (res.some((r) => r.status === "FAILED")) throw new Error(res.find((r) => r.error)?.error);
    return res.length ? "COMPLETED" : "SKIPPED";
  },
};

const MAX_ATTEMPTS = 5;
/** Claims and runs due automations. Safe to run concurrently (atomic claim) and re-run (idempotent handlers). */
export async function processDueAutomations(limit = 50) {
  const now = new Date();
  await db.scheduledAutomation.updateMany({ where: { status: "RUNNING", updatedAt: { lt: new Date(now.getTime() - 15 * 60_000) } }, data: { status: "PENDING" } }); // recover crashed runs
  const due = await db.scheduledAutomation.findMany({ where: { status: "PENDING", runAt: { lte: now } }, orderBy: { runAt: "asc" }, take: limit });
  let done = 0, failed = 0;
  for (const a of due) {
    const claim = await db.scheduledAutomation.updateMany({ where: { id: a.id, status: "PENDING" }, data: { status: "RUNNING", attempts: { increment: 1 } } });
    if (claim.count !== 1) continue;
    const attempt = a.attempts + 1;
    const exec = await db.automationExecution.create({ data: { automationId: a.id, attempt, outcome: "RUNNING" } });
    try {
      const outcome = await handlers[a.type](a);
      await db.scheduledAutomation.update({ where: { id: a.id }, data: { status: outcome, lastError: null } });
      await db.automationExecution.update({ where: { id: exec.id }, data: { outcome, finishedAt: new Date() } });
      done++;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      const final = attempt >= MAX_ATTEMPTS;
      await db.scheduledAutomation.update({ where: { id: a.id }, data: { status: final ? "FAILED" : "PENDING", lastError: msg, runAt: new Date(Date.now() + 2 ** attempt * 60_000) } });
      await db.automationExecution.update({ where: { id: exec.id }, data: { outcome: final ? "FAILED" : "RETRY", error: msg, finishedAt: new Date() } });
      failed++;
    }
  }
  return { processed: due.length, done, failed };
}

/** Safety net: schedule birthdays for customers that lack a pending birthday automation. */
export async function ensureBirthdayAutomations() {
  const rows = await db.customer.findMany({ where: { deletedAt: null, dob: { not: null }, automations: { none: { type: "BIRTHDAY_DAY", status: "PENDING" } } }, select: { id: true }, take: 500 });
  for (const r of rows) await scheduleBirthday(r.id);
  return rows.length;
}

export { discountText };
