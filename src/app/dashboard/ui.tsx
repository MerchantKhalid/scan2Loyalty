import { updateConfig } from "./actions";
import type { Restaurant } from "@prisma/client";

export function Kpi({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return <div className="card !p-4"><p className="text-xs text-zinc-500">{label}</p><p className="mt-1 text-2xl font-semibold">{value}</p>{hint && <p className="text-xs text-zinc-400">{hint}</p>}</div>;
}
export type Field = { name: keyof Restaurant & string; label: string; type?: "number" | "text" | "color" | "textarea"; step?: string; help?: string };
export function ConfigForm({ title, fields, r, description }: { title: string; fields: Field[]; r: Restaurant; description?: string }) {
  return (
    <form action={updateConfig} className="card space-y-4">
      <div><h2>{title}</h2>{description && <p className="text-sm text-zinc-500">{description}</p>}</div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {fields.map((f) => {
          const raw = r[f.name] as unknown;
          const v = Array.isArray(raw) ? raw.join(", ") : raw == null ? "" : String(raw);
          return (
            <div key={f.name} className={f.type === "textarea" ? "sm:col-span-2 lg:col-span-3" : ""}>
              <label className="label">{f.label}</label>
              {f.type === "textarea" ? <textarea className="input" rows={6} name={f.name} defaultValue={v} /> : <input className="input" name={f.name} defaultValue={v} type={f.type === "color" ? "color" : f.type === "number" ? "number" : "text"} step={f.step ?? (f.type === "number" ? "1" : undefined)} min={f.type === "number" ? 0 : undefined} />}
              {f.help && <p className="mt-1 text-xs text-zinc-400">{f.help}</p>}
            </div>
          );
        })}
      </div>
      <button className="btn btn-primary">Save</button>
    </form>
  );
}
export const statusBadge = (s: string) => {
  const good = ["ACTIVE", "SENT", "COMPLETED", "REWARDED", "REDEEMED"], bad = ["FAILED", "VOID", "REJECTED", "CANCELLED"];
  return <span className={`badge ${good.includes(s) ? "badge-green" : bad.includes(s) ? "badge-red" : "badge-amber"}`}>{s}</span>;
};
