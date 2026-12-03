import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { eur, fmtDate } from "@/lib/utils";

export const dynamic = "force-dynamic";
const PAGE = 50;
export default async function Customers({ searchParams: sp }: { searchParams: { q?: string; tag?: string; consent?: string; page?: string } }) {
  const s = await requireSession();
  const page = Math.max(1, Number(sp.page) || 1);
  const where: Prisma.CustomerWhereInput = { restaurantId: s.restaurant.id, deletedAt: null };
  if (sp.q) where.OR = [{ fullName: { contains: sp.q, mode: "insensitive" } }, { email: { contains: sp.q, mode: "insensitive" } }, { phone: { contains: sp.q } }];
  if (sp.tag) where.tags = { has: sp.tag };
  if (sp.consent === "email") where.emailConsent = true;
  if (sp.consent === "sms") where.smsConsent = true;
  const [rows, total] = await Promise.all([
    db.customer.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * PAGE, take: PAGE, include: { loyaltyAccount: true } }),
    db.customer.count({ where }),
  ]);
  const qs = (p: number) => new URLSearchParams({ ...(sp.q ? { q: sp.q } : {}), ...(sp.tag ? { tag: sp.tag } : {}), ...(sp.consent ? { consent: sp.consent } : {}), page: String(p) }).toString();
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3"><h1>Customers <span className="text-base font-normal text-zinc-500">({total})</span></h1>{s.role !== "STAFF" && <a className="btn" href="/api/export/customers">Export CSV</a>}</div>
      <form className="card flex flex-wrap gap-2 !p-3">
        <input name="q" defaultValue={sp.q} placeholder="Search name, email, phone" className="input max-w-xs" />
        <input name="tag" defaultValue={sp.tag} placeholder="Tag" className="input max-w-[10rem]" />
        <select name="consent" defaultValue={sp.consent ?? ""} className="input max-w-[12rem]"><option value="">Any consent</option><option value="email">Email opted-in</option><option value="sms">SMS opted-in</option></select>
        <button className="btn btn-primary">Filter</button>
      </form>
      <div className="card overflow-x-auto !p-0"><table className="tbl">
        <thead><tr><th>Name</th><th>Contact</th><th>Registered</th><th>Visits</th><th>Spend</th><th>Points</th><th>Consent</th><th>Tags</th></tr></thead>
        <tbody>{rows.map((c) => (
          <tr key={c.id}><td><Link className="font-medium underline-offset-2 hover:underline" href={`/dashboard/customers/${c.id}`}>{c.fullName}</Link></td>
            <td className="text-zinc-500">{c.email}<br />{c.phone}</td><td>{fmtDate(c.createdAt, s.restaurant.timezone)}</td><td>{c.visitCount}</td><td>{eur(c.totalSpent, s.restaurant.currency)}</td><td>{c.loyaltyAccount?.balance ?? 0}</td>
            <td>{c.emailConsent && <span className="badge badge-green mr-1">email</span>}{c.smsConsent && <span className="badge badge-green">sms</span>}</td><td>{c.tags.map((t) => <span key={t} className="badge mr-1">{t}</span>)}</td></tr>
        ))}{rows.length === 0 && <tr><td colSpan={8} className="p-6 text-center text-zinc-500">No customers yet. Share a QR code to get started.</td></tr>}</tbody>
      </table></div>
      <div className="flex justify-between text-sm">{page > 1 ? <Link className="btn" href={`?${qs(page - 1)}`}>← Previous</Link> : <span />}{page * PAGE < total && <Link className="btn" href={`?${qs(page + 1)}`}>Next →</Link>}</div>
    </>
  );
}
