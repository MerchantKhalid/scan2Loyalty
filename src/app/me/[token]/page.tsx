import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { appUrl, firstName, fmtDate } from "@/lib/utils";

export const dynamic = "force-dynamic";
export default async function Me({ params }: { params: { token: string } }) {
  const c = await db.customer.findUnique({ where: { profileToken: params.token }, include: { restaurant: true, loyaltyAccount: true } });
  if (!c || c.deletedAt) notFound();
  const r = c.restaurant;
  const [rewards, tx, coupons] = await Promise.all([
    db.loyaltyReward.findMany({ where: { restaurantId: r.id, active: true }, orderBy: { pointsCost: "asc" } }),
    db.loyaltyTransaction.findMany({ where: { customerId: c.id }, orderBy: { createdAt: "desc" }, take: 20 }),
    db.coupon.findMany({ where: { customerId: c.id }, orderBy: { createdAt: "desc" }, take: 20 }),
  ]);
  const bal = c.loyaltyAccount?.balance ?? 0;
  const next = rewards.find((x) => x.pointsCost > bal);
  const prev = [...rewards].reverse().find((x) => x.pointsCost <= bal)?.pointsCost ?? 0;
  const progress = next ? Math.min(100, ((bal - prev) / (next.pointsCost - prev)) * 100) : 100;
  const now = new Date();
  return (
    <main className="mx-auto max-w-md space-y-4 p-4">
      <div className="card text-center" style={{ borderColor: r.brandColor }}>
        <p className="text-sm text-zinc-500">{r.name} · Hi {firstName(c.fullName)}</p>
        <p className="mt-1 text-5xl font-extrabold" style={{ color: r.brandColor }}>{bal}</p>
        <p className="text-sm text-zinc-500">points · {c.loyaltyAccount?.lifetime ?? 0} lifetime</p>
        <div className="mt-3 h-2 rounded-full bg-zinc-200 dark:bg-zinc-800"><div className="h-2 rounded-full" style={{ width: `${progress}%`, background: r.brandColor }} /></div>
        <p className="mt-1 text-xs text-zinc-500">{next ? `${next.pointsCost - bal} points to "${next.name}"` : "You've unlocked every reward 🎉"}</p>
      </div>
      <div className="card"><h2 className="mb-2">Rewards</h2>{rewards.map((x) => <div key={x.id} className="flex justify-between py-1 text-sm"><span>{x.name}</span><span className={bal >= x.pointsCost ? "font-semibold text-emerald-600" : "text-zinc-500"}>{x.pointsCost} pts{bal >= x.pointsCost ? " ✓ ask our team" : ""}</span></div>)}</div>
      <div className="card"><h2 className="mb-2">My coupons</h2>{coupons.length === 0 && <p className="text-sm text-zinc-500">None yet</p>}{coupons.map((x) => { const st = x.status !== "ACTIVE" ? x.status : x.expiresAt < now ? "EXPIRED" : "ACTIVE"; return <a key={x.id} href={`/c/${x.code}`} className="flex justify-between py-1 text-sm"><span>{x.title}</span><span className={st === "ACTIVE" ? "text-emerald-600" : "text-zinc-400"}>{st}</span></a>; })}</div>
      <div className="card"><h2 className="mb-2">History</h2>{tx.map((x) => <div key={x.id} className="flex justify-between py-1 text-sm"><span>{x.note ?? x.type}<span className="block text-xs text-zinc-400">{fmtDate(x.createdAt, r.timezone)}</span></span><span className={x.points >= 0 ? "text-emerald-600" : "text-red-600"}>{x.points > 0 ? "+" : ""}{x.points}</span></div>)}</div>
      <div className="card"><h2>Bring a friend</h2><p className="mt-1 text-sm text-zinc-500">Share your link — when your friend visits and spends, you both get a reward.</p><p className="mt-2 break-all rounded bg-zinc-100 p-2 font-mono text-xs dark:bg-zinc-800">{appUrl()}/r/{(await db.qRCode.findFirst({ where: { restaurantId: r.id, active: true }, orderBy: { createdAt: "asc" } }))?.code}?ref={c.referralCode}</p></div>
      <p className="text-center text-xs text-zinc-400"><a className="underline" href={`/unsubscribe/${c.unsubscribeToken}`}>Manage communication preferences</a></p>
    </main>
  );
}
