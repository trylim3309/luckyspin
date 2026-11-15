// Copies the SKY24 "Lucky Spin" wheel game promotion (with prizes + spin rules)
// from the local dev DB to the production Neon DB (ep-lively-resonance).
// Idempotent: aborts if prod already has a promotion with the same slug.
//
// Run: npx tsx prisma/data-migrations/seed-sky24-wheel-prod.ts
import * as fs from "fs";
import { PrismaClient } from "@prisma/client";
import * as dotenv from "dotenv";

// Prisma's client auto-loads the repo .env (stale ep-square-block DB) before any
// user code runs, so load the true source AFTER it and force-override.
dotenv.config({ path: ".env.development.local", override: true }); // local dev = source
const local = new PrismaClient({ datasourceUrl: process.env.DATABASE_URL });

const prodEnvText = fs.readFileSync("/tmp/luckyspin-prod.env", "utf8");
const prodUrl =
  prodEnvText.match(/^NEONSG_POSTGRES_URL="(.+)"$/m)?.[1] ?? "";
if (!prodUrl) throw new Error("NEONSG_POSTGRES_URL not found");
// Hard guard: prod writes may only ever target the live Singapore Neon host.
if (!prodUrl.includes("ep-lively-resonance")) {
  throw new Error(`Refusing to write: unexpected prod URL host`);
}
const prod = new PrismaClient({ datasourceUrl: prodUrl });

// Local-source promotion (SKY24 Lucky Spin wheel)
const SOURCE_SLUG = "lucky-spin";
const cuid = () =>
  "c" + Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 14);

async function main() {
  const src = await local.promotion.findFirst({
    where: { slug: SOURCE_SLUG, gameType: { not: null } },
    include: { prizes: true, spinCondition: true },
  });
  if (!src) throw new Error(`Source promotion '${SOURCE_SLUG}' not found in local dev DB`);

  const existing = await prod.promotion.findUnique({ where: { slug: SOURCE_SLUG } });
  if (existing) {
    console.log(`Prod already has slug '${SOURCE_SLUG}' (${existing.id}) — aborting, nothing written.`);
    return;
  }

  const promoId = cuid();
  const conditionId = src.spinCondition ? cuid() : null;

  // Atomic: promotion + condition + prizes all committed together or nothing
  await prod.$transaction(async (tx) => {
    // Rows reference each other via FK, so insert order is:
    // condition (promotionId NULL) → promotion → link condition back to promotion
    let createdConditionId: string | null = null;
    if (src.spinCondition) {
      const sc = await tx.spinCondition.create({
        data: {
          id: conditionId!,
          name: src.spinCondition.name,
          spinType: src.spinCondition.spinType,
          maxSpins: src.spinCondition.maxSpins,
          maxSpinsPerDay: src.spinCondition.maxSpinsPerDay,
          minBalanceRequired: src.spinCondition.minBalanceRequired,
          zeroBalanceCanSpin: src.spinCondition.zeroBalanceCanSpin,
          freeSpinEnabled: src.spinCondition.freeSpinEnabled,
          ipLimitEnabled: src.spinCondition.ipLimitEnabled,
          deviceLimitEnabled: src.spinCondition.deviceLimitEnabled,
          winCooldownMinutes: src.spinCondition.winCooldownMinutes,
          startDate: src.spinCondition.startDate,
          endDate: src.spinCondition.endDate,
          isActive: true,
          promotionId: null,
        },
      });
      createdConditionId = sc.id;
      console.log(`Created spin condition ${sc.id} (${sc.name}, ${sc.spinType}, maxSpins=${sc.maxSpins})`);
    }

    const promo = await tx.promotion.create({
      data: {
        id: promoId,
        title: src.title,
        description: src.description,
        remarks: src.remarks,
        imageUrl: src.imageUrl,
        type: src.type,
        discount: src.discount,
        gameType: src.gameType,
        slug: src.slug,
        spinConditionId: createdConditionId,
        team: "SKY24",
        startDate: src.startDate,
        endDate: src.endDate,
        isActive: src.isActive,
      },
    });
    console.log(`Created promotion ${promo.id} (${promo.title}, ${promo.gameType}) — imageUrl ${src.imageUrl?.length ?? 0} bytes`);

    if (createdConditionId) {
      await tx.spinCondition.update({
        where: { id: createdConditionId },
        data: { promotionId: promoId },
      });
    }

    // One INSERT per row keeps each statement well under the machine's
    // multi-MB transfer stall threshold (prize images are 30-500 KB base64).
    const ordered = src.prizes.slice().sort((a, b) => a.displayOrder - b.displayOrder);
    for (const p of ordered) {
      const created = await tx.prize.create({
        data: {
          id: cuid(),
          name: p.name,
          description: p.description,
          imageUrl: p.imageUrl,
          color: p.color,
          value: p.value,
          type: p.type,
          stock: p.stock,
          unlimitedStock: p.unlimitedStock,
          probability: p.probability,
          minBalanceRequired: p.minBalanceRequired,
          dailyWinLimit: p.dailyWinLimit,
          totalWinLimit: p.totalWinLimit,
          // dailyWinCount/totalWinCount are per-environment counters — reset on prod
          isActive: p.isActive,
          displayOrder: p.displayOrder,
          promotionId: promoId,
        },
      });
      console.log(`Created prize ${created.id} "${created.name}" (${p.imageUrl?.length ?? 0} bytes, prob ${p.probability})`);
    }
  });

  // verify
  const check = await prod.promotion.findFirst({
    where: { id: promoId },
    include: { _count: { select: { prizes: true } } },
  });
  console.log(`VERIFY: promotion has ${check?._count.prizes} prizes`);
}

main()
  .catch((e) => { console.error(e); process.exitCode = 1; })
  .finally(async () => { await local.$disconnect(); await prod.$disconnect(); });
