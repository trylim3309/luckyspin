import { PrismaClient } from "@prisma/client";

/**
 * Gives every game promotion its OWN spin-condition row (per-game rules).
 *
 * - For each game promotion (gameType != null): find the condition it
 *   currently uses (or the global active one), clone its values into a
 *   dedicated row with promotionId = the game, and point the game at it.
 * - Identical numbers for every game afterwards, but each team can now
 *   edit their rules independently.
 *
 * Idempotent: run repeatedly safely.
 */
const prisma = new PrismaClient();

async function ensureGlobalTemplate() {
  let template = await prisma.spinCondition.findFirst({
    where: { isActive: true, promotionId: null },
    orderBy: { createdAt: "desc" },
  });
  if (!template) {
    template = await prisma.spinCondition.create({
      data: {
        name: "Global Spin Rules",
        spinType: "FIXED",
        maxSpins: 10,
        maxSpinsPerDay: 10,
        zeroBalanceCanSpin: true,
        freeSpinEnabled: true,
        isActive: true,
      },
    });
  }
  return template;
}

async function main() {
  const template = await ensureGlobalTemplate();

  const games = await prisma.promotion.findMany({
    where: { gameType: { not: null } },
    include: { spinCondition: true },
  });

  let created = 0;
  let relinked = 0;

  for (const game of games) {
    // Already owns a dedicated row → nothing to do
    if (game.spinCondition?.promotionId === game.id) continue;

    // Source values: whatever the game currently uses, else the global template
    const source = game.spinCondition && game.spinCondition.promotionId === null
      ? game.spinCondition
      : game.spinCondition ?? template;

    const owned = await prisma.spinCondition.create({
      data: {
        name: `${game.title} rules`,
        spinType: source.spinType,
        maxSpins: source.spinType === "FIXED" ? (source.maxSpins || 10) : 0,
        maxSpinsPerDay: source.spinType === "DAILY" ? source.maxSpinsPerDay : 0,
        minBalanceRequired: source.minBalanceRequired,
        zeroBalanceCanSpin: source.zeroBalanceCanSpin,
        freeSpinEnabled: source.freeSpinEnabled,
        winCooldownMinutes: source.winCooldownMinutes,
        isActive: true,
        promotionId: game.id,
      },
    });

    await prisma.promotion.update({
      where: { id: game.id },
      data: { spinConditionId: owned.id },
    });

    created++;
  }

  // Free shared rows that no game references anymore stay as "standalone"
  // templates (deposit flow may still reference them via users).

  console.log(`Per-game conditions ready — created ${created} dedicated row(s), relinked games: ${games.length}, current template "${template.name}"`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
