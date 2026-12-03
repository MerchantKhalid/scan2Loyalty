import { notFound } from "next/navigation";
import { requireSession, MANAGERS } from "@/lib/auth";
import { db } from "@/lib/db";
import { fmtDate, eur, renderTemplate } from "@/lib/utils";
import { campaignStats, channelsOf, resolveAudience, SEGMENT_LABEL, type Segment } from "@/lib/campaigns";
import { cancelCampaign, launchCampaign } from "../../actions";
import TestForm from "../../campaign-test";
import { Kpi, statusBadge } from "../../ui";

export const dynamic = "force-dynamic";
export default async function CampaignDetail({ params }: { params: { id: string } }) {
  const s = await requireSession(MANAGERS);
  const c = await db.campaign.findFirst({ where: { id: params.id, restaurantId: s.restaurant.id } });
  if (!c) notFound();
  const seg = c.segment as Segment;
  const editable = c.status === "DRAFT" || c.status === "SCHEDULED";
  const [stats, est] = await Promise.all([
    campaignStats(s.restaurant.id, c.id),
    editable ? Promise.all(channelsOf(c).map(async (ch) => [ch, (await resolveAudience(s.restaurant.id, seg, ch, s.restaurant.timezone)).length] as const)) : Promise.resolve([]),
  ]);
  const preview = renderTemplate(c.body, { first_name: "Maria", restaurant_name: s.restaurant.name, ordering_link: s.restaurant.orderingUrl ?? "https://…", coupon_code: "CMP-ABCD2345", coupon_url: "https://…", discount_text: `${c.couponPercent ?? 20}% OFF` });
  const sent = stats.sent + stats.failed;
  return (
    <>
      <div className="flex items-center gap-3"><h1>{c.name}</h1>{statusBadge(c.status)}</div>
      <p className="text-sm text-zinc-500">{c.channel} · Audience: {SEGMENT_LABEL[seg.type]}{"days" in seg ? ` (${seg.days}d)` : ""}{"minSpend" in seg ? ` (≥ ${eur(seg.minSpend)})` : ""}{"minPoints" in seg ? ` (≥ ${seg.minPoints} pts)` : ""} · Scheduled {fmtDate(c.scheduledAt, s.restaurant.timezone)}</p>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card"><h2 className="mb-2">Preview</h2>{c.subject && <p className="text-sm font-medium">{c.subject}</p>}<pre className="mt-2 whitespace-pre-wrap rounded-lg bg-zinc-100 p-3 font-sans text-sm dark:bg-zinc-800">{preview}</pre></div>
        {editable && <div className="card space-y-4"><h2>Send</h2>
          <p className="text-sm text-zinc-500">Eligible (opted-in) recipients now: {est.map(([ch, n]) => `${ch} ${n}`).join(" · ")}</p>
          <TestForm id={c.id} />
          <form action={launchCampaign} className="flex flex-wrap items-end gap-2"><input type="hidden" name="id" value={c.id} />
            <div><label className="label">Schedule ({s.restaurant.timezone} time) — leave empty to send now</label><input type="datetime-local" name="when" className="input" /></div><button className="btn btn-primary">{c.status === "SCHEDULED" ? "Reschedule / send now" : "Schedule / send"}</button></form>
          <form action={cancelCampaign}><input type="hidden" name="id" value={c.id} /><button className="btn btn-danger">Cancel campaign</button></form></div>}
      </div>
      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Kpi label="Queued" value={String(stats.queued)} /><Kpi label="Delivered (sent)" value={String(stats.sent)} hint={sent ? `${((stats.sent / sent) * 100).toFixed(1)}% success` : ""} /><Kpi label="Failed / skipped" value={`${stats.failed} / ${stats.skipped}`} />
        <Kpi label="Clicks" value={String(stats.clicks)} hint={stats.sent ? `${((stats.clicks / stats.sent) * 100).toFixed(1)}% CTR` : ""} /><Kpi label="Coupons redeemed" value={`${stats.redeemed} / ${stats.issued}`} /><Kpi label="Revenue (7-day)" value={eur(stats.revenue, s.restaurant.currency)} hint={`${stats.converted} customers converted`} />
      </div>
      <p className="text-xs text-zinc-500">“Delivered” means accepted by the email/SMS provider. Revenue = visit spend by recipients within 7 days after the message was sent.</p>
    </>
  );
}
