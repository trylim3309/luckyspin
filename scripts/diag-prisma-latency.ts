import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient({ log: ["error", "warn"] });

async function main() {
  const t3 = Date.now();
  const usersFirst = await prisma.user.findMany({ take: 5 });
  console.log(`FIRST user.findMany(5): ${Date.now() - t3}ms, rows=${usersFirst.length}`);

  const t0 = Date.now();
  const prizes = await prisma.prize.findMany({ where: { isActive: true }, orderBy: { displayOrder: "asc" } });
  console.log(`prize.findMany: ${Date.now() - t0}ms, rows=${prizes.length}`);

  const t1 = Date.now();
  const r = await prisma.$queryRaw`select count(*)::int as n from "Prize"`;
  console.log(`raw count: ${Date.now() - t1}ms`, r);

  const t2 = Date.now();
  const users = await prisma.user.findMany({ take: 5 });
  console.log(`user.findMany(5): ${Date.now() - t2}ms, rows=${users.length}`);
}

main()
  .then(() => prisma.$disconnect())
  .catch((e) => { console.error("FAILED:", e); process.exit(1); });