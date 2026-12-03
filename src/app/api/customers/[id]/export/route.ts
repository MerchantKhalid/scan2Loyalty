import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { exportCustomerData } from "@/lib/customers";
import { audit } from "@/lib/audit";

// GDPR Art. 15/20 – full data export for one customer
export async function GET(_: Request, { params }: { params: { id: string } }) {
  const s = await getSession();
  if (!s || s.role === "STAFF") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const data = await exportCustomerData(s.restaurant.id, params.id);
  if (!data) return NextResponse.json({ error: "Not found" }, { status: 404 });
  await audit(s.restaurant.id, s.user.id, "customer.data_exported", "Customer", params.id);
  return new NextResponse(JSON.stringify(data, null, 2), { headers: { "content-type": "application/json", "content-disposition": `attachment; filename="customer-${params.id}.json"` } });
}
