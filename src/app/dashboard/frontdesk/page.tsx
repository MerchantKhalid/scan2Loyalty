import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { fmtDate, eur } from "@/lib/utils";
import { RedeemForm, VisitForm } from "../frontdesk-forms";

export const dynamic = "force-dynamic";
export default async function FrontDesk() {
  const s = await requireSession();
  const [locations, recent] = await Promise.all([
    db.restaurantLocation.findMany({ where: { restaurantId: s.restaurant.id }, select: { id: true, name: true } }),
    db.couponRedemption.findMany({ where: { restaurantId: s.restaurant.id }, orderBy: { redeemedAt: "desc" }, take: 10, include: { coupon: { include: { customer: { select: { fullName: true } } } } } }),
  ]);
  return (
    <>
      <div><h1>Front desk</h1><p className="text-sm text-zinc-500">For staff: validate/redeem coupons and confirm visits. Redemptions are atomic – a coupon can never be used twice.</p></div>
      <RedeemForm locations={locations} /><VisitForm locations={locations} />
      <div className="card"><h2 className="mb-2">Recent redemptions</h2><table className="tbl"><tbody>{recent.map((r) => <tr key={r.id}><td>{fmtDate(r.redeemedAt, s.restaurant.timezone)}</td><td>{r.coupon.customer.fullName}</td><td>{r.coupon.title}</td><td>{eur(r.amount, s.restaurant.currency)}</td></tr>)}</tbody></table></div>
    </>
  );
}
