import { prisma } from "../../src/lib/prisma";

async function main() {
  const r = (await prisma.$queryRawUnsafe(
    `SELECT title, "targetType", "targetValue", "prizeType", "prizeMode", "prizeValue", "isActive", "createdAt"
     FROM "SaleCommissionPlan" ORDER BY "createdAt" DESC LIMIT 20`
  )) as unknown[];
  console.log(JSON.stringify(r));
  process.exit(0);
}

main().catch((e) => {
  console.error(String(e).slice(0, 300));
  process.exit(1);
});
