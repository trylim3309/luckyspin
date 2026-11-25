// Adds the sale_commission permission to existing ADMIN/MANAGER accounts so
// they keep the Sale Commission menu (their sessions/DB rows predate the key).
// Run with the DATABASE_URL of the target DB (dev + prod).
import { prisma } from "../../src/lib/prisma";

async function main() {
  const r = (await prisma.$executeRawUnsafe(
    `UPDATE "AdminUser"
     SET permissions = array_append(permissions, 'sale_commission')
     WHERE role IN ('ADMIN', 'MANAGER')
       AND NOT permissions @> ARRAY['sale_commission']::text[]`
  )) as unknown as number;
  console.log("accounts updated:", r);
  process.exit(0);
}

main().catch((e) => {
  console.error(String(e).slice(0, 300));
  process.exit(1);
});
