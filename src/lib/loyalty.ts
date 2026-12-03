import type { LoyaltyTxType, Prisma } from "@prisma/client";
import { db } from "./db";
import { issueCoupon } from "./coupons";
import { addDays } from "./utils";

type Tx = Prisma.TransactionClient;

/** Append-only ledger write. Balance is a cached projection; every change has a ledger row. Idempotent by key. */
export async function addLedger(tx: Tx, p: {
  restaurantId: string; customerId: string; type: LoyaltyTxType; points: number; key: string;
  note?: string; visitId?: string; rewardId?: string; expiresAt?: Date;
}) {
  const existing = await tx.loyaltyTransaction.findUnique({ where: { idempotencyKey: p.key } });
  if (existing) return existing;
  const acct = await tx.loyaltyAccount.upsert({
    where: { customerId: p.customerId }, create: { customerId: p.customerId, restaurantId: p.restaurantId }, update: {},
  });
  const earning = p.points > 0 && (p.type === "EARN" || p.type === "BONUS");
  const upd = await tx.loyaltyAccount.update({
    where: { id: acct.id },
    data: { balance: { increment: p.points }, ...(earning ? { lifetime: { increment: p.points } } : {}) },
  });
  if (upd.balance < 0) throw new Error("Insufficient points");
  return tx.loyaltyTransaction.create({ data: {
    restaurantId: p.restaurantId, customerId: p.customerId, accountId: acct.id, type: p.type, points: p.points,
    balanceAfter: upd.balance, note: p.note, visitId: p.visitId, rewardId: p.rewardId, idempotencyKey: p.key, expiresAt: p.expiresAt,
  } });
}

export async function redeemReward(restaurantId: string, customerId: string, rewardId: string) {
  const r = await db.restaurant.findUniqueOrThrow({ where: { id: restaurantId } });
  const reward = await db.loyaltyReward.findFirst({ where: { id: rewardId, restaurantId, active: true } });
  if (!reward) throw new Error("Reward not available");
  const dayAgo = addDays(new Date(), -1);
  const today = await db.loyaltyTransaction.count({ where: { customerId, type: "REDEEM", createdAt: { gte: dayAgo } } });
  if (today >= r.maxRewardRedemptionsPerDay) throw new Error("Daily redemption limit reached");
  return db.$transaction(async (tx) => {
    const acct = await tx.loyaltyAccount.findUnique({ where: { customerId } });
    if (!acct || acct.restaurantId !== restaurantId) throw new Error("No loyalty account");
    // atomic guard against concurrent over-spending
    const g = await tx.loyaltyAccount.updateMany({ where: { id: acct.id, balance: { gte: reward.pointsCost } }, data: { balance: { decrement: reward.pointsCost } } });
    if (g.count !== 1) throw new Error("Not enough points");
    const after = await tx.loyaltyAccount.findUniqueOrThrow({ where: { id: acct.id } });
    await tx.loyaltyTransaction.create({ data: {
      restaurantId, customerId, accountId: acct.id, type: "REDEEM", points: -reward.pointsCost, balanceAfter: after.balance,
      note: `Redeemed: ${reward.name}`, rewardId: reward.id, idempotencyKey: `redeem:${acct.id}:${reward.id}:${Date.now()}:${Math.random()}`,
    } });
    const type = reward.type === "PERCENT" ? "PERCENT" : reward.type === "VIP" ? "FIXED" : reward.type;
    return issueCoupon(tx, {
      restaurantId, customerId, type, source: "LOYALTY", title: reward.name, discountValue: Number(reward.value),
      expiresAt: addDays(new Date(), 30),
    });
  });
}

/** Approximation: expires points from EARN/BONUS rows whose expiry passed, capped at the current balance. */
export async function expirePoints() {
  const rows = await db.loyaltyTransaction.findMany({ where: { expired: false, expiresAt: { lt: new Date() }, points: { gt: 0 } }, take: 500 });
  let n = 0;
  for (const t of rows) {
    await db.$transaction(async (tx) => {
      const acct = await tx.loyaltyAccount.findUniqueOrThrow({ where: { id: t.accountId } });
      const pts = Math.min(t.points, acct.balance);
      await tx.loyaltyTransaction.update({ where: { id: t.id }, data: { expired: true } });
      if (pts > 0) await addLedger(tx, { restaurantId: t.restaurantId, customerId: t.customerId, type: "EXPIRE", points: -pts, key: `expire:${t.id}`, note: "Points expired" });
    });
    n++;
  }
  return n;
}
