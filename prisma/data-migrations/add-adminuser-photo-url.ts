// AdminUser.photoUrl: base64 data-URL avatar (client-downscaled to <=192px PNG).
// Run with: npx tsx prisma/data-migrations/add-adminuser-photo-url.ts
// Uses the DATABASE_URL from env — apply to prod DB before deploying the avatar feature.
import { prisma } from "../../src/lib/prisma";

async function main() {
  await prisma.$executeRawUnsafe(`ALTER TABLE "AdminUser" ADD COLUMN IF NOT EXISTS "photoUrl" TEXT`);
  console.log("AdminUser.photoUrl column ensured");
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
