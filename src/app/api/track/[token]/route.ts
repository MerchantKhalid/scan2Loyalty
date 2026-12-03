import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { appUrl } from "@/lib/utils";

export async function GET(_: Request, { params }: { params: { token: string } }) {
  const d = await db.campaignDelivery.findUnique({ where: { trackingToken: params.token }, include: { campaign: { include: { restaurant: true } } } });
  if (!d) return NextResponse.redirect(appUrl());
  if (!d.clickedAt) await db.campaignDelivery.update({ where: { id: d.id }, data: { clickedAt: new Date() } });
  return NextResponse.redirect(d.campaign.restaurant.orderingUrl ?? appUrl());
}
