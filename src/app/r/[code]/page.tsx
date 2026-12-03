import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import RegisterForm from "./form";

export const dynamic = "force-dynamic";
export default async function Register({ params, searchParams }: { params: { code: string }; searchParams: { ref?: string } }) {
  const qr = await db.qRCode.findFirst({ where: { code: params.code, active: true }, include: { restaurant: true } });
  if (!qr) notFound();
  await db.qRCode.update({ where: { id: qr.id }, data: { scans: { increment: 1 } } });
  const r = qr.restaurant;
  return (
    <main className="mx-auto max-w-md p-4">
      <div className="mb-6 text-center">
        {r.logoUrl && /* eslint-disable-next-line @next/next/no-img-element */ <img src={r.logoUrl} alt={r.name} className="mx-auto mb-3 h-16" />}
        <h1 style={{ color: r.brandColor }}>{r.name}</h1>
        <p className="mt-1 text-zinc-600 dark:text-zinc-400">Join us and get <b>{r.welcomePercent}% OFF</b> your next appetizer 🎁</p>
      </div>
      <div className="card"><RegisterForm qr={qr.code} refCode={searchParams.ref} color={r.brandColor} restaurant={r.name} privacyUrl={r.privacyPolicyUrl ?? `/privacy/${r.slug}`} /></div>
    </main>
  );
}
