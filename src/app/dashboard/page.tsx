import Link from "next/link";
import { requireSession } from "@/lib/auth";
import { overviewStats } from "@/lib/stats";
import { Kpi } from "./ui";
import Charts from "./charts";

export const dynamic = "force-dynamic";
export default async function Overview({ searchParams }: { searchParams: { days?: string; denied?: string } }) {
  const s = await requireSession();
  const days = [7, 30, 90].includes(Number(searchParams.days)) ? Number(searchParams.days) : 30;
  const { kpis, chart } = await overviewStats(s.restaurant, days);
  return (
    <>
      {searchParams.denied && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">You don't have permission to access that page.</p>}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1>Overview</h1><p className="text-sm text-zinc-500">Period metrics cover the last {days} days; totals are all-time.</p></div>
        <div className="flex items-center gap-2">
          {[7, 30, 90].map((d) => <Link key={d} href={`/dashboard?days=${d}`} className={`btn ${d === days ? "btn-primary" : ""}`}>{d}d</Link>)}
          {s.role !== "STAFF" && <a className="btn" href={`/api/export/report?days=${days}`}>Export CSV</a>}
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5">{kpis.map((k) => <Kpi key={k.label} {...k} />)}</div>
      <Charts data={chart} />
    </>
  );
}
