import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { createReward, toggleReward } from "../actions";
import { ConfigForm, Kpi } from "../ui";

export const dynamic = "force-dynamic";
export default async function Loyalty() {
  const s = await requireSession();
  const rid = s.restaurant.id;
  const [rewards, dist, redeemed, top] = await Promise.all([
    db.loyaltyReward.findMany({ where: { restaurantId: rid }, orderBy: { pointsCost: "asc" } }),
    db.loyaltyTransaction.aggregate({ where: { restaurantId: rid, points: { gt: 0 } }, _sum: { points: true } }),
    db.loyaltyTransaction.count({ where: { restaurantId: rid, type: "REDEEM" } }),
    db.loyaltyAccount.findMany({ where: { restaurantId: rid }, orderBy: { lifetime: "desc" }, take: 10, include: { customer: { select: { id: true, fullName: true } } } }),
  ]);
  const admin = s.role === "OWNER" || s.role === "ADMIN";
  return (
    <>
      <h1>Loyalty program</h1>
      <div className="grid gap-3 sm:grid-cols-3"><Kpi label="Points distributed (all time)" value={String(dist._sum.points ?? 0)} /><Kpi label="Rewards redeemed" value={String(redeemed)} /><Kpi label="Rules" value={`${Number(s.restaurant.pointsPerEuro)} pt / €1`} /></div>
      {admin && <ConfigForm title="Earning rules" r={s.restaurant} fields={[
        { name: "pointsPerEuro", label: "Points per €1", type: "number", step: "0.01" }, { name: "firstVisitBonusPoints", label: "First-visit bonus points", type: "number" },
        { name: "pointsExpiryMonths", label: "Points expire after (months, empty = never)", type: "number" }, { name: "maxRewardRedemptionsPerDay", label: "Max reward redemptions / customer / day", type: "number" }]} />}
      <div className="card overflow-x-auto !p-0"><table className="tbl"><thead><tr><th>Reward</th><th>Type</th><th>Points</th><th>Value</th><th>Active</th><th /></tr></thead><tbody>
        {rewards.map((r) => <tr key={r.id}><td>{r.name}</td><td>{r.type}</td><td>{r.pointsCost}</td><td>{Number(r.value) || "—"}</td><td>{r.active ? "yes" : "no"}</td><td>{admin && <form action={toggleReward}><input type="hidden" name="id" value={r.id} /><button className="btn !px-2 !py-1 text-xs">{r.active ? "Disable" : "Enable"}</button></form>}</td></tr>)}</tbody></table></div>
      {admin && <form action={createReward} className="card grid gap-3 sm:grid-cols-5"><h2 className="sm:col-span-5">Add reward tier</h2>
        <div className="sm:col-span-2"><label className="label">Name</label><input name="name" required className="input" placeholder="15% discount" /></div>
        <div><label className="label">Type</label><select name="type" className="input"><option>FREE_APPETIZER</option><option>FREE_DESSERT</option><option>PERCENT</option><option>VIP</option></select></div>
        <div><label className="label">Points cost</label><input name="pointsCost" type="number" min="1" required className="input" /></div>
        <div><label className="label">Value (% or € for VIP)</label><input name="value" type="number" step="0.01" min="0" defaultValue="0" className="input" /></div>
        <div className="sm:col-span-5"><button className="btn btn-primary">Add reward</button></div></form>}
      <div className="card"><h2 className="mb-2">Top members</h2><table className="tbl"><tbody>{top.map((a) => <tr key={a.id}><td><a className="underline" href={`/dashboard/customers/${a.customer.id}`}>{a.customer.fullName}</a></td><td>{a.balance} pts</td><td className="text-zinc-500">{a.lifetime} lifetime</td></tr>)}</tbody></table></div>
    </>
  );
}
