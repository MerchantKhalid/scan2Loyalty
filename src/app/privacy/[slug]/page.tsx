import { notFound } from "next/navigation";
import { db } from "@/lib/db";

export default async function Privacy({ params }: { params: { slug: string } }) {
  const r = await db.restaurant.findUnique({ where: { slug: params.slug } });
  if (!r) notFound();
  return (
    <main className="mx-auto max-w-2xl space-y-3 p-6">
      <h1>Privacy policy – {r.name}</h1>
      {r.privacyPolicyText ? <div className="whitespace-pre-wrap">{r.privacyPolicyText}</div> : (<>
        <p><b>Controller:</b> {r.name}{r.contactEmail ? ` (${r.contactEmail})` : ""}.</p>
        <p><b>Data we collect:</b> name, email, phone number, date of birth, visit and purchase history, loyalty and coupon activity, feedback.</p>
        <p><b>Why:</b> to create your account and rewards (contract), to send marketing by email/SMS/WhatsApp only if you opted in (consent, revocable at any time via the unsubscribe link), and to run our loyalty programme.</p>
        <p><b>Retention:</b> {r.retentionMonths} months after your last activity, then your data is erased/anonymised.</p>
        <p><b>Your rights:</b> access, rectification, erasure, restriction, portability and objection; complaint to the CNPD (Portugal) or your local supervisory authority. Contact us to exercise them.</p>
        <p className="text-sm text-zinc-500">Default template – the restaurant should replace it with its own reviewed policy in Settings.</p>
      </>)}
    </main>
  );
}
