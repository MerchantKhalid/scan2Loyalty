import QRCode from "qrcode";
import { requireSession, MANAGERS } from "@/lib/auth";
import { db } from "@/lib/db";
import { appUrl } from "@/lib/utils";
import { createQr, toggleQr } from "../actions";

export const dynamic = "force-dynamic";
export default async function QrPage() {
  const s = await requireSession(MANAGERS);
  const [qrs, locations, campaigns] = await Promise.all([
    db.qRCode.findMany({ where: { restaurantId: s.restaurant.id }, orderBy: { createdAt: "desc" }, include: { location: true, _count: { select: { customers: true } } } }),
    db.restaurantLocation.findMany({ where: { restaurantId: s.restaurant.id } }),
    db.campaign.findMany({ where: { restaurantId: s.restaurant.id }, select: { id: true, name: true } }),
  ]);
  const imgs = await Promise.all(qrs.map((q) => QRCode.toDataURL(`${appUrl()}/r/${q.code}`, { width: 240, margin: 1 })));
  return (
    <>
      <h1>QR codes</h1>
      <form action={createQr} className="card grid gap-3 sm:grid-cols-5">
        <div className="sm:col-span-2"><label className="label">Label</label><input name="label" required className="input" placeholder="Table 5 / Window / Instagram campaign" /></div>
        <div><label className="label">Type</label><select name="type" className="input"><option>RESTAURANT</option><option>LOCATION</option><option>TABLE</option><option>CAMPAIGN</option></select></div>
        <div><label className="label">Location</label><select name="locationId" className="input"><option value="">—</option>{locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></div>
        <div><label className="label">Campaign</label><select name="campaignId" className="input"><option value="">—</option>{campaigns.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></div>
        <div className="sm:col-span-5"><button className="btn btn-primary">Generate QR code</button></div>
      </form>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{qrs.map((q, i) => (
        <div key={q.id} className="card flex gap-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}<img src={imgs[i]} alt={q.label} className="h-32 w-32 rounded bg-white p-1" />
          <div className="min-w-0 space-y-1 text-sm"><p className="font-semibold">{q.label}</p><p className="text-zinc-500">{q.type}{q.location && ` · ${q.location.name}`}</p><p>{q.scans} scans · {q._count.customers} sign-ups</p>
            <p className="truncate font-mono text-xs text-zinc-400">/r/{q.code}</p>
            <div className="flex gap-2 pt-1"><a className="btn !px-2 !py-1 text-xs" href={`/api/qr/${q.code}`}>Download PNG</a>
              <form action={toggleQr}><input type="hidden" name="id" value={q.id} /><button className="btn !px-2 !py-1 text-xs">{q.active ? "Disable" : "Enable"}</button></form></div></div>
        </div>))}</div>
    </>
  );
}
