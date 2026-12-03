import { notFound } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { setConsent } from "@/lib/customers";
import { clientIp } from "@/lib/auth";

export const dynamic = "force-dynamic";
export default async function Unsubscribe({ params }: { params: { token: string } }) {
  const c = await db.customer.findUnique({ where: { unsubscribeToken: params.token }, include: { restaurant: true } });
  if (!c || c.deletedAt) notFound();
  async function off(fd: FormData) {
    "use server";
    const which = String(fd.get("which"));
    const ip = clientIp();
    if (which === "email" || which === "all") await setConsent(c!.id, "EMAIL", false, "unsubscribe-page", ip);
    if (which === "sms" || which === "all") await setConsent(c!.id, "SMS", false, "unsubscribe-page", ip);
    revalidatePath(`/unsubscribe/${params.token}`);
  }
  return (
    <main className="mx-auto max-w-md p-4"><div className="card space-y-3">
      <h1>Communication preferences</h1>
      <p className="text-sm text-zinc-500">{c.restaurant.name}</p>
      <p>Email: <b>{c.emailConsent ? "subscribed" : "unsubscribed"}</b> · SMS/WhatsApp: <b>{c.smsConsent ? "subscribed" : "unsubscribed"}</b></p>
      <form action={off} className="flex flex-wrap gap-2">
        {c.emailConsent && <button name="which" value="email" className="btn">Unsubscribe from email</button>}
        {c.smsConsent && <button name="which" value="sms" className="btn">Unsubscribe from SMS</button>}
        {(c.emailConsent || c.smsConsent) && <button name="which" value="all" className="btn btn-primary">Unsubscribe from all</button>}
      </form>
      <p className="text-xs text-zinc-500">To have your data deleted or exported, contact {c.restaurant.contactEmail ?? "the restaurant"}.</p>
    </div></main>
  );
}
