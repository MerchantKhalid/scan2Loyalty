import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { overviewStats } from "@/lib/stats";
import { csv } from "@/lib/utils";

export async function GET(req: Request) {
  const s = await getSession();
  if (!s || s.role === "STAFF") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const days = Math.min(365, Math.max(1, Number(new URL(req.url).searchParams.get("days") ?? 30)));
  const st = await overviewStats(s.restaurant, days);
  return new NextResponse(csv([["Metric", `Value (last ${days} days unless noted)`], ...st.kpis.map((k) => [k.label, k.value])]), { headers: { "content-type": "text/csv", "content-disposition": `attachment; filename="report-${days}d.csv"` } });
}
