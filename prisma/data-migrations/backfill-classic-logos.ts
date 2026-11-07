// One-off: the global CampaignSetting.wheelLogoUrl is retired as a logo source.
// Copy it once into every wheel-game promotion that has no logo of its own
// (the per-per-team classic wheels created by migrate-classic-wheel.ts).
// Idempotent: promotions already carrying an image are skipped.
// Run: DATABASE_URL=<local|neon> npx tsx prisma/data-migrations/backfill-classic-logos.ts
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient({ log: ["error", "warn"] });

async function main() {
  const settings = await prisma.campaignSetting.findFirst({
    where: { isActive: true },
    select: { wheelLogoUrl: true },
  });
  if (!settings?.wheelLogoUrl) {
    console.log("No global wheel logo set — nothing to backfill. Done.");
    return;
  }

  const wheelGames = await prisma.promotion.findMany({
    where: { gameType: "WHEEL", imageUrl: null },
    select: { id: true, slug: true, title: true },
  });

  for (const promo of wheelGames) {
    await prisma.promotion.update({
      where: { id: promo.id },
      data: { imageUrl: settings.wheelLogoUrl },
    });
    console.log(`Backfilled logo → ${promo.slug} (${promo.title})`);
  }

  console.log(`${wheelGames.length} wheel promotion(s) updated.`);
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
