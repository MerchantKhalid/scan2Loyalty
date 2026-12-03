import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
const db = new PrismaClient();

async function main() {
  const email = (process.env.SEED_ADMIN_EMAIL ?? "admin@demo.pt").toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD ?? "ChangeMe123!";
  let r = await db.restaurant.findUnique({ where: { slug: "taberna-demo" } });
  if (!r) {
    const org = await db.organization.create({ data: { name: "Demo Group" } });
    r = await db.restaurant.create({ data: {
      organizationId: org.id, name: "Taberna Demo", slug: "taberna-demo", orderingUrl: "https://example.com/order",
      googleReviewUrl: "https://g.page/r/your-place/review", contactEmail: "privacy@example.com",
    } });
    const loc = await db.restaurantLocation.create({ data: { restaurantId: r.id, name: "Lisboa – Chiado", address: "Rua Garrett 1, Lisboa" } });
    await db.qRCode.create({ data: { restaurantId: r.id, locationId: loc.id, label: "Main entrance", type: "RESTAURANT", code: "demo-main" } });
    await db.loyaltyReward.createMany({ data: [
      { restaurantId: r.id, name: "Free appetizer", type: "FREE_APPETIZER", pointsCost: 100 },
      { restaurantId: r.id, name: "Free dessert", type: "FREE_DESSERT", pointsCost: 250 },
      { restaurantId: r.id, name: "15% discount", type: "PERCENT", pointsCost: 500, value: 15 },
      { restaurantId: r.id, name: "VIP reward (€25 off)", type: "VIP", pointsCost: 1000, value: 25 },
    ] });
  }
  const user = await db.user.upsert({ where: { email }, create: { email, name: "Owner", passwordHash: await bcrypt.hash(password, 12) }, update: {} });
  await db.staffMember.upsert({ where: { userId_restaurantId: { userId: user.id, restaurantId: r.id } }, create: { userId: user.id, restaurantId: r.id, role: "OWNER" }, update: {} });
  console.log(`\n✅ Seed complete\n   Login:  ${email} / ${password}\n   Register page: ${process.env.APP_URL ?? "http://localhost:3000"}/r/demo-main\n`);
}
main().finally(() => db.$disconnect());
