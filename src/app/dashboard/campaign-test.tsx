"use client";
import { useFormState } from "react-dom";
import { sendTestCampaign, type FormResult } from "./actions";
export default function TestForm({ id }: { id: string }) {
  const [s, action] = useFormState(sendTestCampaign, {} as FormResult);
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="id" value={id} />
      <div className="min-w-[14rem] flex-1"><label className="label">Send test to an opted-in customer (email or +phone)</label><input name="to" required className="input" /></div>
      <button className="btn">Send test</button>
      {s.message && <p className={`w-full text-sm ${s.ok ? "text-emerald-600" : "text-red-600"}`}>{s.message}</p>}
    </form>
  );
}
