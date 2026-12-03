import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { fmtDate } from "@/lib/utils";
import { ConfigForm, Kpi, statusBadge } from "../ui";

export const dynamic = "force-dynamic";
export default async function Referrals() {
  const s = await requireSession();
  const rows = await db.referral.findMany({ where: { restaurantId: s.restaurant.id }, orderBy: { createdAt: "desc" }, take: 100, include: { referrer: { select: { id: true, fullName: true } }, referred: { select: { id: true, fullName: true } } } });
  const rewarded = rows.filter((r) => r.status === "REWARDED").length;
  const top = await db.referral.groupBy({ by: ["referrerId"], where: { restaurantId: s.restaurant.id, status: "REWARDED" }, _count: true, orderBy: { _count: { referrerId: "desc" } }, take: 5 });
  const names = await db.customer.findMany({ where: { id: { in: top.map((t) => t.referrerId) } }, select: { id: true, fullName: true } });
  return (
    <>
      <h1>Referral program</h1>
      <div className="grid gap-3 sm:grid-cols-3"><Kpi label="Referrals" value={String(rows.length)} /><Kpi label="Rewarded" value={String(rewarded)} /><Kpi label="Conversion" value={rows.length ? `${((rewarded / rows.length) * 100).toFixed(0)}%` : "—"} /></div>
      {(s.role === "OWNER" || s.role === "ADMIN") && <ConfigForm title="Reward rules" description="Rewards are issued only after the referred friend's first qualifying purchase." r={s.restaurant} fields={[
        { name: "referralReferrerPercent", label: "Referrer discount %", type: "number" }, { name: "referralReferredPercent", label: "New customer discount %", type: "number" },
        { name: "referralMinSpend", label: "Qualifying minimum spend (€)", type: "number", step: "0.01" }, { name: "referralBonusPoints", label: "Referrer bonus points", type: "number" }, { name: "referralCouponValidityDays", label: "Reward validity (days)", type: "number" }]} />}
      <div className="card overflow-x-auto !p-0"><table className="tbl"><thead><tr><th>Referrer</th><th>Friend</th><th>Status</th><th>Date</th></tr></thead><tbody>
        {rows.map((r) => <tr key={r.id}><td><a className="underline" href={`/dashboard/customers/${r.referrer.id}`}>{r.referrer.fullName}</a></td><td><a className="underline" href={`/dashboard/customers/${r.referred.id}`}>{r.referred.fullName}</a></td><td>{statusBadge(r.status)}</td><td>{fmtDate(r.createdAt, s.restaurant.timezone)}</td></tr>)}</tbody></table></div>
      <div className="card"><h2 className="mb-2">Top referrers</h2>{top.map((t) => <p key={t.referrerId} className="text-sm">{names.find((n) => n.id === t.referrerId)?.fullName} — {t._count} rewarded</p>)}</div>
    </>
  );
}
