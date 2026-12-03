import QRCode from "qrcode";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { discountText } from "@/lib/coupons";
import { eur, fmtDate, firstName } from "@/lib/utils";

export const dynamic = "force-dynamic";
export default async function CouponPage({ params, searchParams }: { params: { code: string }; searchParams: { welcome?: string } }) {
  const c = await db.coupon.findUnique({ where: { code: params.code.toUpperCase() }, include: { restaurant: true, customer: true } });
  if (!c || c.customer.deletedAt) notFound();
  const r = c.restaurant;
  const now = new Date();
  const state = c.status === "VOID" ? "Void" : c.status === "REDEEMED" ? "Redeemed" : c.expiresAt < now ? "Expired" : c.startsAt > now ? "Not yet valid" : "Valid";
  const qr = await QRCode.toDataURL(c.code, { margin: 1, width: 220 });
  return (
    <main className="mx-auto max-w-md p-4">
      {searchParams.welcome && <p className="mb-3 text-center text-lg font-medium">🎉 Welcome, {firstName(c.customer.fullName)}! Your reward is ready.</p>}
      <div className="overflow-hidden rounded-2xl shadow-lg" style={{ background: r.brandColor }}>
        <div className="p-6 text-white">
          <p className="text-sm opacity-80">{r.name}</p>
          <p className="mt-2 text-4xl font-extrabold">{c.type === "PERCENT" ? `${Number(c.discountValue)}% OFF` : discountText(c.type, c.discountValue)}</p>
          <p className="mt-1 opacity-90">{c.title}</p>
        </div>
        <div className="border-t-2 border-dashed border-white/40 bg-white p-6 text-center text-zinc-900">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={qr} alt="Coupon QR" className="mx-auto h-44 w-44" />
          <p className="mt-3 font-mono text-2xl font-bold tracking-widest">{c.code}</p>
          <p className={`mt-2 inline-block rounded-full px-3 py-1 text-sm font-medium ${state === "Valid" ? "bg-emerald-100 text-emerald-700" : "bg-zinc-200 text-zinc-600"}`}>{state}</p>
          <p className="mt-2 text-sm text-zinc-500">Valid {fmtDate(c.startsAt, r.timezone)} – {fmtDate(c.expiresAt, r.timezone)}</p>
          <ul className="mt-3 space-y-1 text-xs text-zinc-500">
            <li>One-time use. Show this screen to our team before paying.</li>
            {c.eligibleCategories.length > 0 && <li>Applies to: {c.eligibleCategories.join(", ")}</li>}
            {Number(c.minSpend) > 0 && <li>Minimum spend {eur(c.minSpend, r.currency)}</li>}
          </ul>
        </div>
      </div>
      <p className="mt-4 text-center text-sm text-zinc-500">💡 Save this page: add it to your home screen or take a screenshot.</p>
      <p className="mt-2 text-center"><a className="text-sm underline" href={`/me/${c.customer.profileToken}`}>My rewards & points</a></p>
    </main>
  );
}
