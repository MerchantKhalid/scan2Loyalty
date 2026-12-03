import QRCode from "qrcode";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { appUrl } from "@/lib/utils";

export async function GET(req: Request, { params }: { params: { code: string } }) {
  const s = await getSession();
  if (!s) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const qr = await db.qRCode.findFirst({ where: { code: params.code, restaurantId: s.restaurant.id } });
  if (!qr) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const png = await QRCode.toBuffer(`${appUrl()}/r/${qr.code}`, { width: 1024, margin: 2, errorCorrectionLevel: "H" });
  return new NextResponse(png, { headers: { "content-type": "image/png", "content-disposition": `attachment; filename="qr-${qr.code}.png"` } });
}
