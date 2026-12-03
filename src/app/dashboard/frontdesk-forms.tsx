"use client";
import { useFormState, useFormStatus } from "react-dom";
import { frontDeskCheck, frontDeskRedeem, frontDeskVisit, type FormResult } from "./actions";

function Btn({ children, primary }: { children: React.ReactNode; primary?: boolean }) {
  const { pending } = useFormStatus();
  return <button disabled={pending} className={`btn ${primary ? "btn-primary" : ""}`}>{pending ? "…" : children}</button>;
}
function Msg({ s }: { s: FormResult }) { return s.message ? <p className={`mt-3 text-sm ${s.ok ? "text-emerald-600" : "text-red-600"}`}>{s.message}</p> : null; }

export function RedeemForm({ locations }: { locations: { id: string; name: string }[] }) {
  const [check, checkAction] = useFormState(frontDeskCheck, {} as FormResult);
  const [red, redAction] = useFormState(frontDeskRedeem, {} as FormResult);
  return (
    <div className="card space-y-3">
      <h2>Validate & redeem coupon</h2>
      <form className="grid gap-3 sm:grid-cols-3">
        <div><label className="label">Coupon code</label><input name="code" required className="input font-mono uppercase" placeholder="WLC-XXXXXXXX" /></div>
        <div><label className="label">Amount paid (€)</label><input name="amount" type="number" step="0.01" min="0" className="input" placeholder="0.00" /></div>
        <div><label className="label">Location</label><select name="locationId" className="input"><option value="">—</option>{locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></div>
        <div className="flex gap-2 sm:col-span-3"><button formAction={checkAction} className="btn">Check validity</button><button formAction={redAction} className="btn btn-primary">Redeem & record visit</button></div>
      </form>
      <Msg s={red.message ? red : check} />
    </div>
  );
}
export function VisitForm({ locations }: { locations: { id: string; name: string }[] }) {
  const [s, action] = useFormState(frontDeskVisit, {} as FormResult);
  return (
    <form action={action} className="card space-y-3">
      <h2>Record a visit (no coupon)</h2>
      <div className="grid gap-3 sm:grid-cols-3">
        <div><label className="label">Customer email / phone / referral code</label><input name="who" required className="input" /></div>
        <div><label className="label">Amount spent (€)</label><input name="amount" type="number" step="0.01" min="0" required className="input" /></div>
        <div><label className="label">Location</label><select name="locationId" className="input"><option value="">—</option>{locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></div>
      </div>
      <Btn primary>Confirm visit</Btn><Msg s={s} />
    </form>
  );
}
