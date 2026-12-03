import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { fmtDate } from "@/lib/utils";
import { Kpi } from "../ui";

export const dynamic = "force-dynamic";
export default async function FeedbackPage() {
  const s = await requireSession();
  const where = { restaurantId: s.restaurant.id, submittedAt: { not: null } };
  const [rows, agg, dist, sentCount] = await Promise.all([
    db.feedback.findMany({ where, orderBy: { submittedAt: "desc" }, take: 50, include: { customer: { select: { id: true, fullName: true } } } }),
    db.feedback.aggregate({ where, _avg: { rating: true }, _count: true }),
    db.feedback.groupBy({ by: ["rating"], where, _count: true }),
    db.feedback.count({ where: { restaurantId: s.restaurant.id } }),
  ]);
  const max = Math.max(1, ...dist.map((d) => d._count));
  return (
    <>
      <h1>Feedback & reviews</h1>
      <p className="text-sm text-zinc-500">All feedback is shown — nothing is filtered or hidden, and customers are never rewarded for positive reviews. Every respondent sees the Google review link.</p>
      <div className="grid gap-3 sm:grid-cols-3"><Kpi label="Average rating" value={agg._avg.rating ? agg._avg.rating.toFixed(2) : "—"} /><Kpi label="Responses" value={String(agg._count)} /><Kpi label="Response rate" value={sentCount ? `${((agg._count / sentCount) * 100).toFixed(0)}%` : "—"} /></div>
      <div className="card"><h2 className="mb-2">Distribution</h2>{[5, 4, 3, 2, 1].map((n) => { const c = dist.find((d) => d.rating === n)?._count ?? 0; return <div key={n} className="flex items-center gap-2 text-sm"><span className="w-6">{n}★</span><div className="h-3 flex-1 rounded bg-zinc-100 dark:bg-zinc-800"><div className="h-3 rounded bg-amber-400" style={{ width: `${(c / max) * 100}%` }} /></div><span className="w-8 text-right">{c}</span></div>; })}</div>
      <div className="card overflow-x-auto !p-0"><table className="tbl"><thead><tr><th>Date</th><th>Customer</th><th>Rating</th><th>Comment</th></tr></thead><tbody>{rows.map((f) => <tr key={f.id}><td>{fmtDate(f.submittedAt, s.restaurant.timezone)}</td><td><a className="underline" href={`/dashboard/customers/${f.customer.id}`}>{f.customer.fullName}</a></td><td>{"★".repeat(f.rating ?? 0)}</td><td>{f.comment}</td></tr>)}</tbody></table></div>
    </>
  );
}
