import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { fmtDate } from "@/lib/utils";
import { createManualCoupon, voidCoupon } from "../actions";
import { Kpi, statusBadge } from "../ui";

export const dynamic = "force-dynamic";
export default async function Coupons({ searchParams }: { searchParams: { source?: string } }) {
  const s = await requireSession();
  const rid = s.restaurant.id, now = new Date();
  const where = { restaurantId: rid, ...(searchParams.source ? { source: searchParams.source as "WELCOME" } : {}) };
  const [rows, issued, redeemed, active] = await Promise.all([
    db.coupon.findMany({ where, orderBy: { createdAt: "desc" }, take: 100, include: { customer: { select: { id: true, fullName: true } } } }),
    db.coupon.count({ where: { restaurantId: rid } }), db.coupon.count({ where: { restaurantId: rid, status: "REDEEMED" } }),
    db.coupon.count({ where: { restaurantId: rid, status: "ACTIVE", expiresAt: { gt: now } } }),
  ]);
  const canEdit = s.role !== "STAFF";
  return (
    <>
      <h1>Coupons</h1>
      <div className="grid gap-3 sm:grid-cols-3"><Kpi label="Issued" value={String(issued)} /><Kpi label="Redeemed" value={String(redeemed)} hint={issued ? `${((redeemed / issued) * 100).toFixed(1)}%` : ""} /><Kpi label="Active" value={String(active)} /></div>
      {canEdit && <form action={createManualCoupon} className="card grid gap-3 sm:grid-cols-4">
        <h2 className="sm:col-span-4">Issue a coupon manually</h2>
        <div><label className="label">Customer email</label><input name="email" type="email" required className="input" /></div>
        <div><label className="label">Type</label><select name="type" className="input"><option value="PERCENT">Percentage</option><option value="FIXED">Fixed amount</option><option value="FREE_APPETIZER">Free appetizer</option><option value="FREE_DESSERT">Free dessert</option><option value="BOGO">Buy one get one</option></select></div>
        <div><label className="label">Value (% or €)</label><input name="value" type="number" step="0.01" min="0" defaultValue="0" className="input" /></div>
        <div><label className="label">Title</label><input name="title" className="input" placeholder="Thank-you gift" /></div>
        <div><label className="label">Eligible categories</label><input name="categories" className="input" placeholder="Appetizers, Desserts" /></div>
        <div><label className="label">Minimum spend (€)</label><input name="minSpend" type="number" step="0.01" min="0" defaultValue="0" className="input" /></div>
        <div><label className="label">Valid for (days)</label><input name="days" type="number" min="1" defaultValue="14" className="input" /></div>
        <div className="flex items-end"><button className="btn btn-primary">Issue coupon</button></div></form>}
      <div className="flex gap-2 text-sm">{["", "WELCOME", "BIRTHDAY", "REFERRAL", "LOYALTY", "CAMPAIGN", "MANUAL"].map((x) => <a key={x} href={`?source=${x}`} className={`btn !px-2 !py-1 ${searchParams.source === x || (!searchParams.source && !x) ? "btn-primary" : ""}`}>{x || "All"}</a>)}</div>
      <div className="card overflow-x-auto !p-0"><table className="tbl"><thead><tr><th>Code</th><th>Customer</th><th>Offer</th><th>Source</th><th>Valid until</th><th>Status</th><th /></tr></thead><tbody>
        {rows.map((c) => <tr key={c.id}><td className="font-mono text-xs">{c.code}</td><td>{c.customer.fullName}</td><td>{c.title}</td><td>{c.source}</td><td>{fmtDate(c.expiresAt, s.restaurant.timezone).split(",")[0]}</td>
          <td>{statusBadge(c.status === "ACTIVE" && c.expiresAt < now ? "EXPIRED" : c.status)}</td><td>{canEdit && c.status === "ACTIVE" && <form action={voidCoupon}><input type="hidden" name="id" value={c.id} /><button className="btn btn-danger !px-2 !py-1 text-xs">Void</button></form>}</td></tr>)}</tbody></table></div>
    </>
  );
}
