import { prisma } from "../../src/lib/prisma";

async function main() {
  const r = (await prisma.$queryRawUnsafe(
    `SELECT column_name FROM information_schema.columns WHERE table_name = 'AdminUser' AND column_name = 'photoUrl'`
  )) as unknown[];
  console.log("photoUrl column exists:", Array.isArray(r) && r.length > 0);
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
