/*
 * SaleCommissionPlan: commission prize plans for sales agents.
 * targetType options: balance | number | projects | spins | other
 * Prize: prizeType = money | gift | bonus
 */
import { prisma } from "../../src/lib/prisma";

async function main() {
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "SaleCommissionPlan" (
      "id"          TEXT NOT NULL,
      "title"       TEXT NOT NULL,
      "teams"       TEXT[],
      "agentId"     TEXT,
      "targetType"  TEXT NOT NULL DEFAULT 'balance',
      "targetValue" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "periodStart" TIMESTAMP(3),
      "periodEnd"   TIMESTAMP(3),
      "prizeType"   TEXT NOT NULL DEFAULT 'money',
      "prizeValue"  DOUBLE PRECISION NOT NULL DEFAULT 0,
      "prizeNote"   TEXT,
      "isActive"    BOOLEAN NOT NULL DEFAULT true,
      "createdAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "SaleCommissionPlan_pkey" PRIMARY KEY ("id")
    );
  `);
  await prisma.$executeRawUnsafe(`ALTER TABLE "SaleCommissionPlan" ADD COLUMN IF NOT EXISTS "prizeMode" TEXT NOT NULL DEFAULT 'fixed'`);
  await prisma.$executeRawUnsafe(`ALTER TABLE "SaleCommissionPlan" ADD COLUMN IF NOT EXISTS "rank1Prize" DOUBLE PRECISION NOT NULL DEFAULT 0`);
  await prisma.$executeRawUnsafe(`ALTER TABLE "SaleCommissionPlan" ADD COLUMN IF NOT EXISTS "rank2Prize" DOUBLE PRECISION NOT NULL DEFAULT 0`);
  await prisma.$executeRawUnsafe(`ALTER TABLE "SaleCommissionPlan" ADD COLUMN IF NOT EXISTS "rank3Prize" DOUBLE PRECISION NOT NULL DEFAULT 0`);
  console.log("SaleCommissionPlan table ensured (with prizeMode)");
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
