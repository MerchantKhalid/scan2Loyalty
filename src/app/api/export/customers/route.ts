import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { csv } from "@/lib/utils";
import { audit } from "@/lib/audit";

export async function GET() {
  const s = await getSession();
  if (!s || s.role === "STAFF") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const rows = await db.customer.findMany({ where: { restaurantId: s.restaurant.id, deletedAt: null }, include: { loyaltyAccount: true }, orderBy: { createdAt: "desc" } });
  await audit(s.restaurant.id, s.user.id, "customers.exported", "Customer");
  const out = csv([["Name", "Email", "Phone", "DOB", "Registered", "Source", "Visits", "Spent", "Last visit", "Points", "Email consent", "SMS consent", "Tags"],
    ...rows.map((c) => [c.fullName, c.email, c.phone, c.dob?.toISOString().slice(0, 10), c.createdAt.toISOString(), c.acquisitionSource, c.visitCount, Number(c.totalSpent), c.lastVisitAt?.toISOString(), c.loyaltyAccount?.balance ?? 0, c.emailConsent ? "yes" : "no", c.smsConsent ? "yes" : "no", c.tags.join("|")])]);
  return new NextResponse(out, { headers: { "content-type": "text/csv", "content-disposition": 'attachment; filename="customers.csv"' } });
}
