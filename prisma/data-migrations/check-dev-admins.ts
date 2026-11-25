import { prisma } from "../../src/lib/prisma";

async function main() {
  const r = (await prisma.$queryRawUnsafe(
    `SELECT id, name, role, permissions FROM "AdminUser" WHERE role IN ('ADMIN', 'SUPER_ADMIN', 'MANAGER') LIMIT 5`
  )) as unknown[];
  console.log(JSON.stringify(r));
  process.exit(0);
}

main().catch((e) => {
  console.error(String(e).slice(0, 300));
  process.exit(1);
});
