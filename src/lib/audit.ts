import { db } from "./db";
import type { Prisma } from "@prisma/client";
export async function audit(restaurantId: string | null, actorId: string | null, action: string, entity?: string, entityId?: string, meta?: Prisma.InputJsonValue) {
  await db.auditLog.create({ data: { restaurantId, actorId, action, entity, entityId, meta } }).catch(() => {});
}
