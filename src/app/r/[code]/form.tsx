"use client";
import { useFormState, useFormStatus } from "react-dom";
import { register, type RegState } from "./actions";

function Submit({ color }: { color: string }) {
  const { pending } = useFormStatus();
  return <button disabled={pending} style={{ background: color }} className="w-full rounded-lg px-4 py-3 font-semibold text-white disabled:opacity-60">{pending ? "Creating your reward…" : "Get my reward"}</button>;
}
export default function RegisterForm({ qr, refCode, color, privacyUrl, restaurant }: { qr: string; refCode?: string; color: string; privacyUrl: string; restaurant: string }) {
  const [state, action] = useFormState<RegState, FormData>(register, {});
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="qr" value={qr} />
      <input type="hidden" name="ref" value={refCode ?? ""} />
      <input type="text" name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden />
      <div><label className="label">Full name</label><input className="input" name="fullName" required autoComplete="name" /></div>
      <div><label className="label">Email</label><input className="input" type="email" name="email" required autoComplete="email" /></div>
      <div><label className="label">Phone (with country code)</label><input className="input" type="tel" name="phone" placeholder="+351 912 345 678" required autoComplete="tel" /></div>
      <div><label className="label">Date of birth (for your birthday gift)</label><input className="input" type="date" name="dob" required autoComplete="bday" /></div>
      <div className="space-y-2 rounded-lg bg-zinc-50 p-3 text-sm dark:bg-zinc-800/50">
        <label className="flex gap-2"><input type="checkbox" name="consentEmail" className="mt-1" /><span>I agree to receive offers and rewards from {restaurant} by <b>email</b>. (optional)</span></label>
        <label className="flex gap-2"><input type="checkbox" name="consentSms" className="mt-1" /><span>I agree to receive offers and rewards from {restaurant} by <b>SMS / WhatsApp</b>. (optional)</span></label>
        <label className="flex gap-2"><input type="checkbox" name="privacy" required className="mt-1" /><span>I have read and accept the <a className="underline" href={privacyUrl} target="_blank">privacy policy</a>. (required)</span></label>
        <p className="text-xs text-zinc-500">You can unsubscribe at any time. Your reward is shown on screen even if you don't opt in to messages.</p>
      </div>
      {state.error && <p className="text-sm text-red-600" role="alert">{state.error}</p>}
      <Submit color={color} />
    </form>
  );
}
