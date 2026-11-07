// One-off cleanup (local DB): consolidate to exactly 3 lucky games.
//   1. Lucky Spin  (WHEEL, finished)      → SKY24   (slug lucky-spin)
//   2. Win Slot    (SLOT, developing)     → KING88  (slug win-slot)
//   3. Puzzle      (PUZZLE, coming soon)  → B88     (slug puzzle, inactive = hidden
//                                                   from players until it exists)
// Everything else game-typed is removed; its prize inventory is preserved by
// moving to the new home (demo pools) or unassigning to the retired Global pool.
// Idempotent: safe to run repeatedly.
// Run: DATABASE_URL=<local> npx tsx prisma/data-migrations/clean-games-2026-11.ts
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient({ log: ["error", "warn"] });

const KEEP_END = (days: number) => new Date(Date.now() + days * 86_400_000);

async function main() {
  // ── 1. Sky24: rename the classic wheel into "Lucky Spin", clean slug ──────
  const lucky = await prisma.promotion.findUnique({ where: { slug: "classic-wheel-sky24" } });
  if (lucky) {
    await prisma.promotion.update({
      where: { id: lucky.id },
      data: { title: "Lucky Spin", slug: "lucky-spin" },
    });
    console.log("SKY24: classic-wheel-sky24 → Lucky Spin (/lucky-spin)");
  }

  // ── 2. King88: "Win Slot" (developing), inherits the Slot Demo pool ───────
  let winSlot = await prisma.promotion.findUnique({ where: { slug: "win-slot" } });
  if (!winSlot) {
    winSlot = await prisma.promotion.create({
      data: {
        title: "Win Slot",
        gameType: "SLOT",
        slug: "win-slot",
        team: "KING88",
        isActive: true, // still testable locally while under development
        startDate: new Date("2026-11-01T00:00:00"),
        endDate: KEEP_END(60),
      },
    });
    const demo = await prisma.promotion.findUnique({
      where: { slug: "slot-demo" },
      include: { prizes: { select: { id: true } } },
    });
    if (demo) {
      await prisma.prize.updateMany({
        where: { id: { in: demo.prizes.map((p) => p.id) } },
        data: { promotionId: winSlot.id },
      });
      // take over the demo's per-game rules row instead of creating a duplicate
      await prisma.spinCondition.updateMany({
        where: { promotionId: demo.id },
        data: { promotionId: winSlot.id },
      });
    }
    console.log("KING88: Win Slot created (/win-slot) with the demo prize pool");
  }

  // ── 3. B88: "Puzzle" (coming soon, inactive → hidden from players) ────────
  const puzzle = await prisma.promotion.findUnique({ where: { slug: "puzzle" } });
  if (!puzzle) {
    const created = await prisma.promotion.create({
      data: {
        title: "Puzzle",
        gameType: "PUZZLE",
        slug: "puzzle",
        team: "B88",
        // coming soon: active but opens in the future (upcoming teaser in the hub)
        isActive: true,
        startDate: new Date(Date.now() + 21 * 86_400_000),
        endDate: KEEP_END(90),
      },
    });
    await prisma.spinCondition.create({
      data: { name: "Puzzle rules", promotionId: created.id, isActive: true },
    });
    console.log("B88: Puzzle placeholder created (inactive until engine ships)");
  }

  // ── 4. Remove the no-longer-used games (prizes preserved, history intact) ─
  const remove = ["slot-demo", "newyear-gift", "free-spins-friday", "classic-wheel-king88", "classic-wheel-b88"];
  for (const slug of remove) {
    const promo = await prisma.promotion.findUnique({ where: { slug } });
    if (!promo) continue;
    // Unassign the prize inventory (keeps prizes + their spin history usable;
    // they surface under the Prizes page's retired Global tab)
    await prisma.prize.updateMany({ where: { promotionId: promo.id }, data: { promotionId: null } });
    await prisma.resultControl.deleteMany({ where: { promotionId: promo.id } });
    await prisma.spinCondition.deleteMany({ where: { promotionId: promo.id } });
    await prisma.promotion.delete({ where: { id: promo.id } });
    console.log(`Removed: ${slug}`);
  }

  const final = await prisma.promotion.findMany({
    where: { gameType: { not: null } },
    select: { slug: true, gameType: true, team: true, isActive: true },
  });
  console.log("\nLucky games now:", final);
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
