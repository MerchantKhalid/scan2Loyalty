import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { eur, fmtDate } from "@/lib/utils";
import { eraseCustomer, redeemRewardAction, updateCustomer } from "../../actions";
import { Kpi, statusBadge } from "../../ui";

export const dynamic = "force-dynamic";
export default async function CustomerDetail({ params }: { params: { id: string } }) {
  const s = await requireSession();
  const tz = s.restaurant.timezone, cur = s.restaurant.currency;
  const c = await db.customer.findFirst({ where: { id: params.id, restaurantId: s.restaurant.id }, include: {
    loyaltyAccount: true, consents: { orderBy: { createdAt: "desc" } }, referredCustomers: { select: { id: true, fullName: true } }, referredBy: { select: { id: true, fullName: true } },
    coupons: { orderBy: { createdAt: "desc" } }, visits: { orderBy: { visitedAt: "desc" }, take: 20 }, loyaltyTransactions: { orderBy: { createdAt: "desc" }, take: 20 },
    deliveries: { orderBy: { createdAt: "desc" }, take: 20, include: { campaign: { select: { name: true } } } },
  } });
  if (!c) notFound();
  const rewards = await db.loyaltyReward.findMany({ where: { restaurantId: s.restaurant.id, active: true }, orderBy: { pointsCost: "asc" } });
  const now = new Date(), bal = c.loyaltyAccount?.balance ?? 0;
  const active = c.coupons.filter((x) => x.status === "ACTIVE" && x.expiresAt > now), redeemed = c.coupons.filter((x) => x.status === "REDEEMED");
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h1>{c.fullName}{c.deletedAt && <span className="badge badge-red ml-2">erased</span>}</h1><p className="text-sm text-zinc-500">{c.email} · {c.phone ?? "—"} · DOB {c.dob?.toISOString().slice(0, 10) ?? "—"}</p>
          <p className="text-xs text-zinc-400">Registered {fmtDate(c.createdAt, tz)} via {c.acquisitionSource}{c.referredBy && ` (referred by ${c.referredBy.fullName})`} · Referral code <span className="font-mono">{c.referralCode}</span></p></div>
        {s.role !== "STAFF" && !c.deletedAt && <div className="flex gap-2"><a className="btn" href={`/api/customers/${c.id}/export`}>Export data (GDPR)</a>
          {(s.role === "OWNER" || s.role === "ADMIN") && <form action={eraseCustomer}><input type="hidden" name="id" value={c.id} /><button className="btn btn-danger">Erase customer</button></form>}</div>}
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Kpi label="Visits" value={String(c.visitCount)} /><Kpi label="Total spend" value={eur(c.totalSpent, cur)} /><Kpi label="Last visit" value={c.lastVisitAt ? fmtDate(c.lastVisitAt, tz).split(",")[0] : "—"} />
        <Kpi label="Points" value={String(bal)} hint={`${c.loyaltyAccount?.lifetime ?? 0} lifetime`} /><Kpi label="Referred" value={String(c.referredCustomers.length)} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <form action={updateCustomer} className="card space-y-3"><h2>Notes & tags</h2><input type="hidden" name="id" value={c.id} />
          <div><label className="label">Tags (comma separated)</label><input className="input" name="tags" defaultValue={c.tags.join(", ")} /></div>
          <div><label className="label">Notes</label><textarea className="input" rows={4} name="notes" defaultValue={c.notes ?? ""} /></div><button className="btn btn-primary">Save</button></form>
        <div className="card"><h2 className="mb-2">Communication & consent</h2><p className="text-sm">Email: {c.emailConsent ? statusBadge("ACTIVE") : statusBadge("VOID")} · SMS/WhatsApp: {c.smsConsent ? statusBadge("ACTIVE") : statusBadge("VOID")}</p>
          <table className="tbl mt-2"><tbody>{c.consents.map((x) => <tr key={x.id}><td>{x.channel}</td><td>{x.granted ? "granted" : "withdrawn"}</td><td className="text-zinc-500">{x.source} · v{x.policyVersion}</td><td className="text-zinc-500">{fmtDate(x.createdAt, tz)}</td></tr>)}</tbody></table></div>
      </div>
      {s.role !== "STAFF" && !c.deletedAt && <div className="card"><h2 className="mb-2">Redeem loyalty reward</h2><div className="flex flex-wrap gap-2">{rewards.map((r) => <form key={r.id} action={redeemRewardAction}><input type="hidden" name="customerId" value={c.id} /><input type="hidden" name="rewardId" value={r.id} /><button disabled={bal < r.pointsCost} className="btn">{r.name} · {r.pointsCost} pts</button></form>)}</div><p className="mt-2 text-xs text-zinc-500">Deducts points via the ledger and issues a loyalty coupon the customer can use.</p></div>}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card"><h2 className="mb-2">Coupons ({active.length} active · {redeemed.length} redeemed)</h2><table className="tbl"><tbody>{c.coupons.map((x) => <tr key={x.id}><td className="font-mono text-xs">{x.code}</td><td>{x.title}</td><td>{statusBadge(x.status === "ACTIVE" && x.expiresAt < now ? "EXPIRED" : x.status)}</td><td className="text-zinc-500">{fmtDate(x.expiresAt, tz).split(",")[0]}</td></tr>)}</tbody></table></div>
        <div className="card"><h2 className="mb-2">Visits</h2><table className="tbl"><tbody>{c.visits.map((v) => <tr key={v.id}><td>{fmtDate(v.visitedAt, tz)}</td><td>{eur(v.amount, cur)}</td><td className="text-zinc-500">{v.source}</td></tr>)}</tbody></table></div>
        <div className="card"><h2 className="mb-2">Loyalty ledger</h2><table className="tbl"><tbody>{c.loyaltyTransactions.map((t) => <tr key={t.id}><td>{fmtDate(t.createdAt, tz)}</td><td>{t.note ?? t.type}</td><td className={t.points >= 0 ? "text-emerald-600" : "text-red-600"}>{t.points > 0 ? "+" : ""}{t.points}</td><td className="text-zinc-500">{t.balanceAfter}</td></tr>)}</tbody></table></div>
        <div className="card"><h2 className="mb-2">Campaign history</h2><table className="tbl"><tbody>{c.deliveries.map((d) => <tr key={d.id}><td>{d.campaign.name}</td><td>{d.channel}</td><td>{statusBadge(d.status)}</td><td className="text-zinc-500">{d.clickedAt ? "clicked" : ""}</td></tr>)}</tbody></table></div>
      </div>
      {c.referredCustomers.length > 0 && <div className="card"><h2 className="mb-2">Referred customers</h2>{c.referredCustomers.map((r) => <p key={r.id} className="text-sm">{r.fullName}</p>)}</div>}
    </>
  );
}
