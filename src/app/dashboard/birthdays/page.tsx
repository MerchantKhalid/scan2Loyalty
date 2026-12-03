import { Prisma } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { ConfigForm, Kpi } from "../ui";

export const dynamic = "force-dynamic";
export default async function Birthdays() {
  const s = await requireSession();
  const rid = s.restaurant.id, year = new Date().getFullYear();
  const [issued, redeemed, scheduled, upcoming] = await Promise.all([
    db.coupon.count({ where: { restaurantId: rid, source: "BIRTHDAY" } }),
    db.coupon.count({ where: { restaurantId: rid, source: "BIRTHDAY", status: "REDEEMED" } }),
    db.scheduledAutomation.count({ where: { restaurantId: rid, type: "BIRTHDAY_DAY", status: "PENDING" } }),
    db.$queryRaw<{ id: string; fullName: string; d: string }[]>(Prisma.sql`
      SELECT id, "fullName", to_char(dob, 'MM-DD') AS d FROM "Customer"
      WHERE "restaurantId" = ${rid} AND "deletedAt" IS NULL AND dob IS NOT NULL
        AND EXTRACT(MONTH FROM dob) = EXTRACT(MONTH FROM now()) ORDER BY EXTRACT(DAY FROM dob) LIMIT 100`),
  ]);
  return (
    <>
      <h1>Birthday campaigns</h1>
      <p className="text-sm text-zinc-500">Fully automatic: a message {s.restaurant.birthdayAdvanceDays} days before, a coupon (one per customer per year) and a message on the day at 10:00 {s.restaurant.timezone}. Rescheduled every year.</p>
      <div className="grid gap-3 sm:grid-cols-4"><Kpi label="Birthday coupons issued" value={String(issued)} /><Kpi label="Redeemed" value={String(redeemed)} hint={issued ? `${((redeemed / issued) * 100).toFixed(0)}%` : ""} /><Kpi label="Scheduled" value={String(scheduled)} /><Kpi label="This month" value={String(upcoming.length)} /></div>
      {(s.role === "OWNER" || s.role === "ADMIN") && <ConfigForm title="Settings" r={s.restaurant} fields={[{ name: "birthdayAdvanceDays", label: "Advance message (days before)", type: "number" }, { name: "birthdayValidityDays", label: "Coupon valid for (days after birthday)", type: "number" }]} />}
      <div className="card"><h2 className="mb-2">Birthdays this month ({year})</h2><table className="tbl"><tbody>{upcoming.map((u) => <tr key={u.id}><td><a className="underline" href={`/dashboard/customers/${u.id}`}>{u.fullName}</a></td><td className="text-zinc-500">{u.d}</td></tr>)}</tbody></table></div>
    </>
  );
}
