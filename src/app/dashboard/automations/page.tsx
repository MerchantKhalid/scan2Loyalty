import { requireSession, MANAGERS } from "@/lib/auth";
import { db } from "@/lib/db";
import { DEFAULT_TEMPLATES } from "@/lib/constants";
import { fmtDate } from "@/lib/utils";
import { resetTemplate, retryAutomation, saveTemplate } from "../actions";
import { ConfigForm, Kpi, statusBadge } from "../ui";

export const dynamic = "force-dynamic";
export default async function Automations() {
  const s = await requireSession(MANAGERS);
  const rid = s.restaurant.id;
  const [groups, recent, custom] = await Promise.all([
    db.scheduledAutomation.groupBy({ by: ["status"], where: { restaurantId: rid }, _count: true }),
    db.scheduledAutomation.findMany({ where: { restaurantId: rid }, orderBy: { runAt: "desc" }, take: 40, include: { customer: { select: { fullName: true } } } }),
    db.messageTemplate.findMany({ where: { restaurantId: rid, channel: "EMAIL" } }),
  ]);
  const n = (st: string) => groups.find((g) => g.status === st)?._count ?? 0;
  return (
    <>
      <h1>Automation workflows</h1>
      <p className="text-sm text-zinc-500">Welcome → 7-day reminder · Visit → feedback request · Birthday → advance + day-of message. Jobs run every 5 minutes with retries (exponential back-off, 5 attempts), idempotency keys and per-attempt logs.</p>
      <div className="grid gap-3 sm:grid-cols-5">{["PENDING", "COMPLETED", "SKIPPED", "RUNNING", "FAILED"].map((x) => <Kpi key={x} label={x} value={String(n(x))} />)}</div>
      <ConfigForm title="Timing" r={s.restaurant} fields={[{ name: "reminderDelayDays", label: "Coupon reminder after (days)", type: "number" }, { name: "feedbackDelayHours", label: "Feedback message after visit (hours)", type: "number" }, { name: "welcomeValidityDays", label: "Welcome coupon validity (days)", type: "number" }, { name: "welcomePercent", label: "Welcome discount %", type: "number" }, { name: "welcomeMinSpend", label: "Welcome min spend (€)", type: "number", step: "0.01" }, { name: "welcomeCategories", label: "Eligible categories (comma)" }]} />
      <div className="card space-y-4"><h2>Message templates</h2><p className="text-xs text-zinc-500">Used for both email and SMS. Variables: {"{{first_name}} {{restaurant_name}} {{coupon_code}} {{coupon_url}} {{discount_text}} {{validity_days}} {{feedback_link}} {{profile_link}}"}. Opt-out links are appended automatically.</p>
        {Object.entries(DEFAULT_TEMPLATES).map(([key, d]) => { const cu = custom.find((x) => x.key === key); return (
          <form key={key} action={saveTemplate} className="grid gap-2 rounded-lg border border-zinc-200 p-3 dark:border-zinc-800"><input type="hidden" name="key" value={key} />
            <p className="text-sm font-medium">{d.label} {cu && <span className="badge badge-amber">customised</span>}</p>
            <input name="subject" className="input" defaultValue={cu?.subject ?? d.subject} /><textarea name="body" rows={3} className="input" defaultValue={cu?.body ?? d.body} />
            <div className="flex gap-2"><button className="btn btn-primary">Save</button>{cu && <button formAction={resetTemplate} className="btn">Reset to default</button>}</div></form>); })}</div>
      <div className="card overflow-x-auto !p-0"><table className="tbl"><thead><tr><th>Run at</th><th>Type</th><th>Customer</th><th>Status</th><th>Attempts</th><th>Error</th><th /></tr></thead><tbody>
        {recent.map((a) => <tr key={a.id}><td>{fmtDate(a.runAt, s.restaurant.timezone)}</td><td>{a.type}</td><td>{a.customer.fullName}</td><td>{statusBadge(a.status)}</td><td>{a.attempts}</td><td className="max-w-xs truncate text-red-600">{a.lastError}</td><td>{a.status === "FAILED" && <form action={retryAutomation}><input type="hidden" name="id" value={a.id} /><button className="btn !px-2 !py-1 text-xs">Retry</button></form>}</td></tr>)}</tbody></table></div>
    </>
  );
}
