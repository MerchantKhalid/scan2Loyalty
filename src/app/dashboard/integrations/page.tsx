import { requireSession, ADMINS } from "@/lib/auth";
import { appUrl } from "@/lib/utils";
import { regenerateApiKey } from "../actions";

const on = (v?: string) => (v ? <span className="badge badge-green">configured</span> : <span className="badge badge-amber">not set – dev console mode</span>);
export default async function Integrations() {
  const s = await requireSession(ADMINS);
  const base = appUrl();
  return (
    <>
      <h1>Integrations</h1>
      <div className="card space-y-2 text-sm"><h2>Providers</h2><p>Email (Resend): {on(process.env.RESEND_API_KEY)}</p><p>SMS/WhatsApp (Twilio, {process.env.TWILIO_CHANNEL ?? "sms"}): {on(process.env.TWILIO_AUTH_TOKEN)}</p><p>Background jobs (Inngest): {on(process.env.INNGEST_SIGNING_KEY ?? process.env.INNGEST_EVENT_KEY)} <span className="text-zinc-500">(local dev uses the Inngest dev server)</span></p></div>
      <div className="card space-y-3"><h2>POS / API access</h2><p className="text-sm text-zinc-500">Send the key in an <code>x-api-key</code> header. Keep it secret; regenerate if leaked.</p>
        <p className="break-all rounded bg-zinc-100 p-2 font-mono text-xs dark:bg-zinc-800">{s.restaurant.apiKey}</p>
        <form action={regenerateApiKey}><button className="btn btn-danger">Regenerate key</button></form>
        <pre className="overflow-x-auto rounded bg-zinc-100 p-3 text-xs dark:bg-zinc-800">{`# Validate a coupon
curl -X POST ${base}/api/coupons/validate -H "x-api-key: KEY" -H "content-type: application/json" \\
  -d '{"code":"WLC-ABCD2345","amount":42.5}'

# Redeem a coupon (also records the visit & awards points)
curl -X POST ${base}/api/coupons/redeem -H "x-api-key: KEY" -H "content-type: application/json" \\
  -d '{"code":"WLC-ABCD2345","amount":42.5,"externalRef":"pos-ticket-1042"}'

# Record a visit / purchase (idempotent on externalRef)
curl -X POST ${base}/api/visits -H "x-api-key: KEY" -H "content-type: application/json" \\
  -d '{"email":"maria@example.com","amount":42.5,"externalRef":"pos-ticket-1042"}'`}</pre></div>
    </>
  );
}
