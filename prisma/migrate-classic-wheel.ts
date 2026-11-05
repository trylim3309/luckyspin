import { PrismaClient } from "@prisma/client";

/**
 * Converts the shared "classic" wheel into one real game promotion per team,
 * the same as any game created in Admin → Games.
 *
 * - Creates promotion `classic-wheel-<team>` (gameType WHEEL) per team
 * - Clones the currently-global prizes (promotionId = null) into each team's
 *   pool, so every player keeps today's odds
 * - Deactivates the original global prize rows (nothing spins them anymore)
 *
 * Idempotent: safe to run repeatedly.
 */
const prisma = new PrismaClient();

const TEAMS = ["KING88", "SKY24", "B88"] as const;
type Team = (typeof TEAMS)[number];

async function migrateTeam(team: Team) {
  const promotion = await prisma.promotion.upsert({
    where: { slug: `classic-wheel-${team.toLowerCase()}` },
    update: { isActive: true, isClosed: false, gameType: "WHEEL" },
    create: {
      title: `Classic Wheel — ${team}`,
      description: `${team}'s classic spin wheel. Every player of ${team} spins this pool.`,
      remarks: "auto-created classic wheel migration",
      type: "OTHER",
      discount: 0,
      gameType: "WHEEL",
      slug: `classic-wheel-${team.toLowerCase()}`,
      team,
      startDate: new Date("2026-01-01T00:00:00.000Z"),
      endDate: new Date("2099-12-31T23:59:59.999Z"),
      isActive: true,
    },
  });

  // Clone the global (unassigned) prizes into this team's pool
  const globalPrizes = await prisma.prize.findMany({
    where: { promotionId: null },
  });

  for (const prize of globalPrizes) {
    const clonedName = prize.name;
    const exists = await prisma.prize.findFirst({
      where: { promotionId: promotion.id, name: clonedName },
    });
    if (!exists) {
      await prisma.prize.create({
        data: {
          name: clonedName,
          description: prize.description,
          imageUrl: prize.imageUrl,
          color: prize.color,
          value: prize.value,
          type: prize.type,
          stock: prize.stock,
          unlimitedStock: prize.unlimitedStock,
          probability: prize.probability,
          minBalanceRequired: prize.minBalanceRequired,
          dailyWinLimit: prize.dailyWinLimit,
          totalWinLimit: prize.totalWinLimit,
          isActive: prize.isActive,
          displayOrder: prize.displayOrder,
          promotionId: promotion.id,
        },
      });
    }
  }

  return promotion.id;
}

async function main() {
  const summary: Record<string, number> = {};
  for (const team of TEAMS) {
    await migrateTeam(team);
    const promo = await prisma.promotion.findUnique({ where: { slug: `classic-wheel-${team.toLowerCase()}` } });
    summary[team] = promo ? (await prisma.prize.count({ where: { promotionId: promo.id } })) : 0;
  }

  // Retire the shared global pool: nothing spins it once every team has its
  // own classic wheel. Deactivate (keep rows for stock/prize history).
  await prisma.prize.updateMany({
    where: { promotionId: null },
    data: { isActive: false },
  });

  console.log("Classic wheel migrated per team:", summary);
  console.log("Global (unassigned) prize rows deactivated.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
