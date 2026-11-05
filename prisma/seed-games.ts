import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

// Dev-only seed for lucky-game promotions (run against the LOCAL database).
const prisma = new PrismaClient();

async function main() {
  // Extra demo users for team gating checks
  const demoPassword = await bcrypt.hash("demo123", 12);
  await prisma.user.upsert({
    where: { username: "demo_king" },
    update: {},
    create: {
      username: "demo_king",
      passwordHash: demoPassword,
      firstName: "King",
      lastName: "Tester",
      phone: "1110000001",
      balance: 100,
      team: "KING88",
    },
  });
  await prisma.user.upsert({
    where: { username: "demo_sky" },
    update: {},
    create: {
      username: "demo_sky",
      passwordHash: demoPassword,
      firstName: "Sky",
      lastName: "Tester",
      phone: "1110000002",
      balance: 100,
      team: "SKY24",
    },
  });

  // A dedicated spin-condition for the campaign
  const condition = await prisma.spinCondition.upsert({
    where: { id: "promo-condition" },
    update: {},
    create: {
      id: "promo-condition",
      name: "Free Spins Friday — 5 spins",
      spinType: "FIXED",
      maxSpins: 5,
      freeSpinEnabled: true,
      isActive: true,
    },
  });

  // Lucky game promotion for KING88
  const now = new Date();
  const in7 = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  await prisma.promotion.upsert({
    where: { slug: "free-spins-friday" },
    update: { isActive: true, isClosed: false },
    create: {
      title: "Free Spins Friday",
      description: "Lucky wheel for KING88 customers — 5 free spins, prizes up to $10!",
      type: "FREE_SPIN",
      gameType: "WHEEL",
      slug: "free-spins-friday",
      spinConditionId: condition.id,
      team: "KING88",
      startDate: new Date(now.getTime() - 1 * 60 * 60 * 1000),
      endDate: in7,
      isActive: true,
    },
  });

  const promotion = await prisma.promotion.findUnique({ where: { slug: "free-spins-friday" } });
  if (!promotion) throw new Error("Promotion seed failed");

  // Game-bound demo account: can only log into and play this promotion
  const boundPassword = await bcrypt.hash("demo123", 12);
  await prisma.user.upsert({
    where: { username: "fsf_player" },
    update: { promotionId: promotion.id, team: promotion.team },
    create: {
      username: "fsf_player",
      passwordHash: boundPassword,
      firstName: "Game",
      lastName: "Player",
      phone: "1110000003",
      balance: 50,
      team: promotion.team,
      promotionId: promotion.id,
      totalSpins: 5,
    },
  });

  // Prize pool exclusive to this promotion
  const promoPrizes = [
    { id: "fsf-10", name: "$10 KING Cash", color: "#f43f5e", type: "MONEY" as const, value: 10, stock: 20, probability: 10 },
    { id: "fsf-5", name: "$5 KING Cash", color: "#22c55e", type: "MONEY" as const, value: 5, stock: 50, probability: 20 },
    { id: "fsf-1", name: "$1 Bonus", color: "#eab308", type: "MONEY" as const, value: 1, stock: 200, probability: 30 },
    { id: "fsf-fs", name: "Free Spin", color: "#a855f7", type: "FREE_SPIN" as const, value: 0, stock: 100, probability: 20 },
    { id: "fsf-empty", name: "Better Luck Next Time", color: "#6b7280", type: "EMPTY" as const, value: 0, stock: 0, probability: 20 },
  ];
  for (const p of promoPrizes) {
    await prisma.prize.upsert({
      where: { id: p.id },
      update: { promotionId: promotion.id },
      create: { ...p, promotionId: promotion.id, isActive: true, displayOrder: 0, unlimitedStock: false },
    });
  }

  console.log("Game seed completed — promotion 'Free Spins Friday' ready at /promo/free-spins-friday");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
