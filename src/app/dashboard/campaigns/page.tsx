import Link from "next/link";
import { requireSession, MANAGERS } from "@/lib/auth";
import { db } from "@/lib/db";
import { fmtDate } from "@/lib/utils";
import { SEGMENT_LABEL } from "@/lib/campaigns";
import { createCampaign } from "../actions";
import { statusBadge } from "../ui";

export const dynamic = "force-dynamic";
const MONDAY = `MONDAY SPECIAL!\nBUY ONE GET ONE FREE!\nToday only, from 3 PM to 6 PM.\nBring your friend and enjoy your favourite meal together!\nPlace your order now: {{ordering_link}}`;
export default async function Campaigns() {
  const s = await requireSession(MANAGERS);
  const rows = await db.campaign.findMany({ where: { restaurantId: s.restaurant.id }, orderBy: { createdAt: "desc" }, take: 50, include: { _count: { select: { deliveries: true } } } });
  return (
    <>
      <h1>Marketing campaigns</h1>
      <form action={createCampaign} className="card grid gap-3 sm:grid-cols-4">
        <h2 className="sm:col-span-4">New campaign</h2>
        <div className="sm:col-span-2"><label className="label">Name</label><input name="name" required className="input" placeholder="Monday BOGO" /></div>
        <div><label className="label">Channel</label><select name="channel" className="input"><option value="EMAIL">Email</option><option value="SMS">SMS / WhatsApp</option><option value="BOTH">Both</option></select></div>
        <div><label className="label">Email subject</label><input name="subject" className="input" placeholder="Monday special 🍽️" /></div>
        <div className="sm:col-span-4"><label className="label">Message — variables: {"{{first_name}} {{restaurant_name}} {{ordering_link}} {{coupon_code}} {{coupon_url}} {{discount_text}}"}</label><textarea name="body" required rows={6} className="input" defaultValue={MONDAY} /></div>
        <div className="sm:col-span-2"><label className="label">Audience</label><select name="segment" className="input">{Object.entries(SEGMENT_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
        <div><label className="label">Days (inactive / new)</label><input name="segDays" type="number" min="1" defaultValue="30" className="input" /></div>
        <div><label className="label">Min spend € (high-value)</label><input name="segSpend" type="number" min="0" defaultValue="100" className="input" /></div>
        <div><label className="label">Min lifetime points (loyalty level)</label><input name="segPoints" type="number" min="0" defaultValue="250" className="input" /></div>
        <div><label className="label">Attach coupon % (optional)</label><input name="couponPercent" type="number" min="0" max="100" className="input" placeholder="e.g. 20" /></div>
        <div><label className="label">Coupon valid (days)</label><input name="couponDays" type="number" min="1" defaultValue="7" className="input" /></div>
        <div className="sm:col-span-4"><button className="btn btn-primary">Create draft</button><span className="ml-3 text-xs text-zinc-500">Only customers who opted in to the chosen channel are ever targeted. You can preview, test, schedule or send on the next screen.</span></div>
      </form>
      <div className="card overflow-x-auto !p-0"><table className="tbl"><thead><tr><th>Name</th><th>Channel</th><th>Status</th><th>Scheduled</th><th>Deliveries</th></tr></thead><tbody>
        {rows.map((c) => <tr key={c.id}><td><Link className="font-medium underline" href={`/dashboard/campaigns/${c.id}`}>{c.name}</Link></td><td>{c.channel}</td><td>{statusBadge(c.status)}</td><td>{fmtDate(c.scheduledAt, s.restaurant.timezone)}</td><td>{c._count.deliveries}</td></tr>)}</tbody></table></div>
    </>
  );
}
