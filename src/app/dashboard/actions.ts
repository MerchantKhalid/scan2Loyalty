"use server";
import bcrypt from "bcryptjs";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { Role } from "@prisma/client";
import { db } from "@/lib/db";
import { ADMINS, MANAGERS, clientIp, createSession, destroySession, requireSession } from "@/lib/auth";
import { rateLimit } from "@/lib/ratelimit";
import { audit } from "@/lib/audit";
import { genCode, issueCoupon, redeemCoupon, validateCoupon } from "@/lib/coupons";
import { recordVisit } from "@/lib/visits";
import { redeemReward } from "@/lib/loyalty";
import { anonymizeCustomer } from "@/lib/customers";
import { sendTemplated } from "@/lib/messaging";
import { inngest } from "@/lib/inngest";
import { addDays, normalizePhone, token, zonedToUtc } from "@/lib/utils";
import type { Segment } from "@/lib/campaigns";

export type FormResult = { ok?: boolean; message?: string };
const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const num = (fd: FormData, k: string) => Number(fd.get(k) ?? 0);
const refresh = () => revalidatePath("/dashboard", "layout");

// ---------- auth ----------
export async function loginAction(fd: FormData) {
  const ip = clientIp();
  const email = str(fd, "email").toLowerCase();
  if (!rateLimit(`login:${ip}`, 10, 10 * 60_000) || !rateLimit(`login:${email}`, 8, 10 * 60_000)) redirect("/login?error=1");
  const u = await db.user.findUnique({ where: { email } });
  const ok = u ? await bcrypt.compare(str(fd, "password"), u.passwordHash) : await bcrypt.compare("x", "$2a$10$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvalidinv");
  if (!u || !ok) redirect("/login?error=1");
  await createSession(u.id);
  redirect("/dashboard");
}
export async function logoutAction() { destroySession(); redirect("/login"); }

// ---------- generic configuration (whitelisted fields) ----------
const CONFIG: Record<string, "int" | "dec" | "str" | "strnull" | "list" | "intnull"> = {
  name: "str", brandColor: "str", timezone: "str", currency: "str", logoUrl: "strnull", contactEmail: "strnull", googleReviewUrl: "strnull", orderingUrl: "strnull",
  privacyPolicyUrl: "strnull", privacyPolicyText: "strnull", menuCategories: "list",
  welcomePercent: "int", welcomeValidityDays: "int", welcomeMinSpend: "dec", welcomeCategories: "list",
  reminderDelayDays: "int", feedbackDelayHours: "int", birthdayAdvanceDays: "int", birthdayValidityDays: "int",
  pointsPerEuro: "dec", pointsExpiryMonths: "intnull", firstVisitBonusPoints: "int", maxRewardRedemptionsPerDay: "int",
  referralReferrerPercent: "int", referralReferredPercent: "int", referralMinSpend: "dec", referralBonusPoints: "int", referralCouponValidityDays: "int", retentionMonths: "int",
};
export async function updateConfig(fd: FormData) {
  const s = await requireSession(ADMINS);
  const data: Record<string, unknown> = {};
  for (const [k, t] of Object.entries(CONFIG)) {
    if (!fd.has(k)) continue;
    const v = str(fd, k);
    if (t === "int" || t === "dec") { const n = Number(v); if (!Number.isFinite(n) || n < 0) continue; data[k] = t === "int" ? Math.round(n) : n; }
    else if (t === "intnull") data[k] = v === "" ? null : Math.max(1, Math.round(Number(v)));
    else if (t === "strnull") data[k] = v || null;
    else if (t === "list") data[k] = v.split(",").map((x) => x.trim()).filter(Boolean);
    else if (v) data[k] = v;
  }
  if (typeof data.timezone === "string") { try { new Intl.DateTimeFormat("en", { timeZone: data.timezone }); } catch { delete data.timezone; } }
  await db.restaurant.update({ where: { id: s.restaurant.id }, data });
  await audit(s.restaurant.id, s.user.id, "settings.updated", "Restaurant", s.restaurant.id, { keys: Object.keys(data) });
  refresh();
}
export async function regenerateApiKey() {
  const s = await requireSession(ADMINS);
  await db.restaurant.update({ where: { id: s.restaurant.id }, data: { apiKey: token(24) } });
  await audit(s.restaurant.id, s.user.id, "apikey.regenerated");
  refresh();
}
export async function addLocation(fd: FormData) {
  const s = await requireSession(ADMINS);
  if (str(fd, "name")) await db.restaurantLocation.create({ data: { restaurantId: s.restaurant.id, name: str(fd, "name"), address: str(fd, "address") || null } });
  refresh();
}
export async function saveTemplate(fd: FormData) {
  const s = await requireSession(MANAGERS);
  const key = str(fd, "key"), body = str(fd, "body");
  if (!body) return;
  for (const channel of ["EMAIL", "SMS"] as const)
    await db.messageTemplate.upsert({ where: { restaurantId_key_channel: { restaurantId: s.restaurant.id, key, channel } }, create: { restaurantId: s.restaurant.id, key, channel, body, subject: str(fd, "subject") || null }, update: { body, subject: str(fd, "subject") || null } });
  refresh();
}
export async function resetTemplate(fd: FormData) {
  const s = await requireSession(MANAGERS);
  await db.messageTemplate.deleteMany({ where: { restaurantId: s.restaurant.id, key: str(fd, "key") } });
  refresh();
}

// ---------- team ----------
export async function addStaff(fd: FormData) {
  const s = await requireSession(ADMINS);
  const p = z.object({ email: z.string().email(), name: z.string().min(2), password: z.string().min(10), role: z.enum(["ADMIN", "MANAGER", "STAFF"]) }).safeParse({ email: str(fd, "email").toLowerCase(), name: str(fd, "name"), password: str(fd, "password"), role: str(fd, "role") });
  if (!p.success) return;
  const user = await db.user.upsert({ where: { email: p.data.email }, create: { email: p.data.email, name: p.data.name, passwordHash: await bcrypt.hash(p.data.password, 12) }, update: {} });
  await db.staffMember.upsert({ where: { userId_restaurantId: { userId: user.id, restaurantId: s.restaurant.id } }, create: { userId: user.id, restaurantId: s.restaurant.id, role: p.data.role as Role }, update: { role: p.data.role as Role } });
  await audit(s.restaurant.id, s.user.id, "staff.added", "User", user.id, { role: p.data.role });
  refresh();
}
export async function removeStaff(fd: FormData) {
  const s = await requireSession(ADMINS);
  const m = await db.staffMember.findFirst({ where: { id: str(fd, "id"), restaurantId: s.restaurant.id } });
  if (m && m.role !== "OWNER" && m.id !== s.staffId) { await db.staffMember.delete({ where: { id: m.id } }); await audit(s.restaurant.id, s.user.id, "staff.removed", "StaffMember", m.id); }
  refresh();
}

// ---------- QR ----------
export async function createQr(fd: FormData) {
  const s = await requireSession(MANAGERS);
  const locationId = str(fd, "locationId") || null, campaignId = str(fd, "campaignId") || null;
  if (locationId && !(await db.restaurantLocation.findFirst({ where: { id: locationId, restaurantId: s.restaurant.id } }))) return;
  if (campaignId && !(await db.campaign.findFirst({ where: { id: campaignId, restaurantId: s.restaurant.id } }))) return;
  await db.qRCode.create({ data: { restaurantId: s.restaurant.id, label: str(fd, "label") || "QR code", type: str(fd, "type") as "RESTAURANT", locationId, campaignId, code: genCode("Q", 7).toLowerCase() } });
  refresh();
}
export async function toggleQr(fd: FormData) {
  const s = await requireSession(MANAGERS);
  const q = await db.qRCode.findFirst({ where: { id: str(fd, "id"), restaurantId: s.restaurant.id } });
  if (q) await db.qRCode.update({ where: { id: q.id }, data: { active: !q.active } });
  refresh();
}

// ---------- coupons / front desk ----------
export async function createManualCoupon(fd: FormData) {
  const s = await requireSession(MANAGERS);
  const c = await db.customer.findFirst({ where: { restaurantId: s.restaurant.id, email: str(fd, "email").toLowerCase(), deletedAt: null } });
  if (!c) return;
  const type = str(fd, "type") as "PERCENT";
  await issueCoupon(db, { restaurantId: s.restaurant.id, customerId: c.id, type, source: "MANUAL", title: str(fd, "title") || "Special offer", discountValue: num(fd, "value"), eligibleCategories: str(fd, "categories").split(",").map((x) => x.trim()).filter(Boolean), minSpend: num(fd, "minSpend"), expiresAt: addDays(new Date(), Math.max(1, num(fd, "days") || 14)) });
  await audit(s.restaurant.id, s.user.id, "coupon.created", "Customer", c.id);
  refresh();
}
export async function voidCoupon(fd: FormData) {
  const s = await requireSession(MANAGERS);
  await db.coupon.updateMany({ where: { id: str(fd, "id"), restaurantId: s.restaurant.id, status: "ACTIVE" }, data: { status: "VOID" } });
  await audit(s.restaurant.id, s.user.id, "coupon.voided", "Coupon", str(fd, "id"));
  refresh();
}
export async function frontDeskCheck(_: FormResult, fd: FormData): Promise<FormResult> {
  const s = await requireSession();
  const amt = fd.get("amount") ? num(fd, "amount") : undefined;
  const v = await validateCoupon(s.restaurant.id, str(fd, "code"), amt);
  return v.valid ? { ok: true, message: `✅ Valid: ${v.coupon.title} for ${v.coupon.customer.fullName}${v.coupon.eligibleCategories.length ? ` (applies to ${v.coupon.eligibleCategories.join(", ")})` : ""}` } : { ok: false, message: `❌ ${v.reason}` };
}
export async function frontDeskRedeem(_: FormResult, fd: FormData): Promise<FormResult> {
  const s = await requireSession();
  const amount = num(fd, "amount");
  if (!(amount >= 0)) return { ok: false, message: "Enter the amount paid" };
  const r = await redeemCoupon({ restaurantId: s.restaurant.id, code: str(fd, "code"), amount, staffId: s.staffId, locationId: str(fd, "locationId") || undefined });
  if (!r.ok) return { ok: false, message: `❌ ${r.reason}` };
  await recordVisit({ restaurantId: s.restaurant.id, customerId: r.coupon.customer.id, amount, source: "STAFF", staffId: s.staffId, locationId: str(fd, "locationId") || undefined, externalRef: `redeem:${r.redemption.id}` });
  refresh();
  return { ok: true, message: `✅ Redeemed "${r.coupon.title}" for ${r.coupon.customer.fullName}. Visit recorded and points awarded.` };
}
export async function frontDeskVisit(_: FormResult, fd: FormData): Promise<FormResult> {
  const s = await requireSession();
  const q = str(fd, "who").toLowerCase(), phone = normalizePhone(q);
  const c = await db.customer.findFirst({ where: { restaurantId: s.restaurant.id, deletedAt: null, OR: [{ email: q }, ...(phone ? [{ phone }] : []), { referralCode: q.toUpperCase() }] } });
  if (!c) return { ok: false, message: "❌ Customer not found (use email, +country phone, or referral code)" };
  const amount = num(fd, "amount");
  const r = await recordVisit({ restaurantId: s.restaurant.id, customerId: c.id, amount, source: "MANUAL", staffId: s.staffId, locationId: str(fd, "locationId") || undefined });
  refresh();
  return { ok: true, message: `✅ Visit recorded for ${c.fullName}${r.duplicate ? " (duplicate ignored)" : ""}.` };
}

// ---------- customers ----------
export async function updateCustomer(fd: FormData) {
  const s = await requireSession();
  const tags = str(fd, "tags").split(",").map((t) => t.trim()).filter(Boolean);
  await db.customer.updateMany({ where: { id: str(fd, "id"), restaurantId: s.restaurant.id }, data: { notes: str(fd, "notes") || null, tags } });
  refresh();
}
export async function eraseCustomer(fd: FormData) {
  const s = await requireSession(ADMINS);
  await anonymizeCustomer(s.restaurant.id, str(fd, "id"), s.user.id, "manual-request");
  redirect("/dashboard/customers");
}
export async function redeemRewardAction(fd: FormData) {
  const s = await requireSession(MANAGERS);
  const c = await db.customer.findFirst({ where: { id: str(fd, "customerId"), restaurantId: s.restaurant.id, deletedAt: null } });
  if (!c) return;
  try { await redeemReward(s.restaurant.id, c.id, str(fd, "rewardId")); await audit(s.restaurant.id, s.user.id, "reward.redeemed", "Customer", c.id); } catch { /* surfaced as unchanged balance */ }
  refresh();
}

// ---------- loyalty rewards ----------
export async function createReward(fd: FormData) {
  const s = await requireSession(ADMINS);
  await db.loyaltyReward.create({ data: { restaurantId: s.restaurant.id, name: str(fd, "name"), type: str(fd, "type") as "PERCENT", pointsCost: Math.max(1, num(fd, "pointsCost")), value: num(fd, "value") } });
  refresh();
}
export async function toggleReward(fd: FormData) {
  const s = await requireSession(ADMINS);
  const r = await db.loyaltyReward.findFirst({ where: { id: str(fd, "id"), restaurantId: s.restaurant.id } });
  if (r) await db.loyaltyReward.update({ where: { id: r.id }, data: { active: !r.active } });
  refresh();
}

// ---------- campaigns ----------
function parseSegment(fd: FormData): Segment {
  const t = str(fd, "segment");
  switch (t) {
    case "INACTIVE": return { type: "INACTIVE", days: Math.max(1, num(fd, "segDays") || 30) };
    case "HIGH_VALUE": return { type: "HIGH_VALUE", minSpend: num(fd, "segSpend") || 100 };
    case "LOYALTY_LEVEL": return { type: "LOYALTY_LEVEL", minPoints: num(fd, "segPoints") || 250 };
    case "NEW": return { type: "NEW", days: Math.max(1, num(fd, "segDays") || 30) };
    case "BIRTHDAY_MONTH": case "REFERRERS": return { type: t };
    default: return { type: "ALL" };
  }
}
export async function createCampaign(fd: FormData) {
  const s = await requireSession(MANAGERS);
  const c = await db.campaign.create({ data: {
    restaurantId: s.restaurant.id, name: str(fd, "name") || "Untitled campaign", channel: str(fd, "channel") as "EMAIL", subject: str(fd, "subject") || null,
    body: str(fd, "body"), segment: parseSegment(fd), couponPercent: num(fd, "couponPercent") || null, couponValidityDays: num(fd, "couponDays") || 7,
  } });
  await audit(s.restaurant.id, s.user.id, "campaign.created", "Campaign", c.id);
  redirect(`/dashboard/campaigns/${c.id}`);
}
export async function launchCampaign(fd: FormData) {
  const s = await requireSession(MANAGERS);
  const c = await db.campaign.findFirst({ where: { id: str(fd, "id"), restaurantId: s.restaurant.id, status: { in: ["DRAFT", "SCHEDULED"] } } });
  if (!c) return;
  const when = str(fd, "when"); // datetime-local, interpreted in restaurant timezone
  let at = new Date();
  if (when) { const m = when.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/); if (m) at = zonedToUtc(+m[1], +m[2], +m[3], +m[4], s.restaurant.timezone, +m[5]); }
  await db.campaign.update({ where: { id: c.id }, data: { status: "SCHEDULED", scheduledAt: at } });
  await audit(s.restaurant.id, s.user.id, "campaign.launched", "Campaign", c.id, { at: at.toISOString() });
  if (at <= new Date()) await inngest.send({ name: "campaign/send", data: { campaignId: c.id } }).catch(() => {}); // else picked up by the 5-min scheduler
  revalidatePath(`/dashboard/campaigns/${c.id}`);
}
export async function cancelCampaign(fd: FormData) {
  const s = await requireSession(MANAGERS);
  await db.campaign.updateMany({ where: { id: str(fd, "id"), restaurantId: s.restaurant.id, status: { in: ["DRAFT", "SCHEDULED"] } }, data: { status: "CANCELLED" } });
  refresh();
}
export async function sendTestCampaign(_: FormResult, fd: FormData): Promise<FormResult> {
  const s = await requireSession(MANAGERS);
  const c = await db.campaign.findFirst({ where: { id: str(fd, "id"), restaurantId: s.restaurant.id } });
  const to = str(fd, "to").toLowerCase();
  if (!c) return { ok: false, message: "Campaign not found" };
  // Test messages only go to an existing, consenting customer of this restaurant (never to arbitrary addresses)
  const phone = normalizePhone(to);
  const cust = await db.customer.findFirst({ where: { restaurantId: s.restaurant.id, deletedAt: null, OR: [{ email: to }, ...(phone ? [{ phone }] : [])] } });
  if (!cust) return { ok: false, message: "Test recipient must be an existing customer (e.g. a staff member who registered via QR and opted in)." };
  const res = await sendTemplated({ restaurant: s.restaurant, customer: cust, body: `[TEST] ${c.body}`, subject: `[TEST] ${c.subject ?? c.name}`, vars: { ordering_link: s.restaurant.orderingUrl ?? "" } });
  return res.length ? { ok: res.every((r) => r.status === "SENT"), message: res.map((r) => `${r.channel}: ${r.status}${r.error ? " – " + r.error : ""}`).join(" · ") } : { ok: false, message: "That customer has not opted in to any channel." };
}

// ---------- automations ----------
export async function retryAutomation(fd: FormData) {
  const s = await requireSession(MANAGERS);
  await db.scheduledAutomation.updateMany({ where: { id: str(fd, "id"), restaurantId: s.restaurant.id, status: "FAILED" }, data: { status: "PENDING", attempts: 0, runAt: new Date() } });
  refresh();
}
