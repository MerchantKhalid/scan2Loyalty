"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { clientIp } from "@/lib/auth";
import { rateLimit } from "@/lib/ratelimit";
import { registerCustomer } from "@/lib/customers";
import { sendTemplated } from "@/lib/messaging";
import { ageFrom, normalizePhone } from "@/lib/utils";

export type RegState = { error?: string };
const schema = z.object({
  fullName: z.string().trim().min(2, "Please enter your full name").max(120),
  email: z.string().trim().toLowerCase().email("Invalid email"),
  phone: z.string().min(6, "Phone number required"),
  dob: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date of birth required"),
});

export async function register(_: RegState, fd: FormData): Promise<RegState> {
  const ip = clientIp();
  if (!rateLimit(`reg:${ip}`, 10, 10 * 60_000)) return { error: "Too many attempts. Please try again later." };
  if (fd.get("website")) redirect("/"); // honeypot
  const code = String(fd.get("qr") ?? "");
  const qr = await db.qRCode.findFirst({ where: { code, active: true } });
  if (!qr) return { error: "This QR code is not active." };

  const p = schema.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: p.error.issues[0].message };
  const phone = normalizePhone(p.data.phone);
  if (!phone) return { error: "Phone must include the country code, e.g. +351 912 345 678" };
  const dob = new Date(p.data.dob + "T00:00:00Z");
  if (isNaN(+dob) || ageFrom(dob) < 16 || ageFrom(dob) > 110) return { error: "You must be at least 16 years old to register." };
  if (fd.get("privacy") !== "on") return { error: "Please accept the privacy policy to continue." };

  const res = await registerCustomer({
    qrId: qr.id, qrCode: qr.code, restaurantId: qr.restaurantId, campaignId: qr.campaignId, fullName: p.data.fullName, email: p.data.email, phone, dob,
    consentEmail: fd.get("consentEmail") === "on", consentSms: fd.get("consentSms") === "on", referralCode: String(fd.get("ref") ?? "") || undefined, ip,
  });
  if (res.existing) {
    // Privacy-safe: never reveal account data to whoever typed the details; message the contact on file instead.
    const r = await db.restaurant.findUniqueOrThrow({ where: { id: qr.restaurantId } });
    if (rateLimit(`existing:${res.customer.id}`, 2, 3_600_000)) await sendTemplated({ restaurant: r, customer: res.customer, key: "EXISTING" }).catch(() => {});
    redirect(`/r/${code}/existing`);
  }
  redirect(`/c/${res.coupon.code}?welcome=1`);
}
