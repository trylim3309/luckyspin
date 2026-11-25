import { prisma } from "../../src/lib/prisma";

async function main() {
  const r = (await prisma.$queryRawUnsafe(
    `SELECT id, name, role FROM "AdminUser" WHERE "isActive" = true ORDER BY "createdAt" ASC LIMIT 5`
  )) as unknown[];
  console.log(JSON.stringify(r));
  process.exit(0);
}

main().catch((e) => {
  console.error(String(e).slice(0, 200));
  process.exit(1);
});
