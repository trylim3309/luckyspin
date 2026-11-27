// One-time priority backfill to the 2-value system (FREQUENT / LAPSED):
//   1. every OCCASIONAL row -> LAPSED (OCCASIONAL is retired)
//   2. every FREQUENT row with no lastPlayDate -> LAPSED (can't be confirmed
//      as recent players — these are the imported rows that showed
//      "FREQUENT" with a blank Last Play column)
//   3. every FREQUENT row with a lastPlayDate >= 15 days old -> LAPSED
//      (fixes stale hand-entered rows too)
// DB target: whatever DATABASE_URL is in the environment — CHECK the host
// shown in the output before trusting the result on production.
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const host = process.env.DATABASE_URL ? new URL(process.env.DATABASE_URL).host : "(no DATABASE_URL)";
  console.log("Using DB:", host);

  const before = await prisma.oldCustomer.groupBy({ by: ["priority"], _count: true });
  console.log("Before:", before.map((r) => `${r.priority}=${r._count}`).join(", "));

  const noDateResult = await prisma.oldCustomer.updateMany({
    where: { priority: "FREQUENT", lastPlayDate: null },
    data: { priority: "LAPSED" },
  });
  console.log("FREQUENT with no lastPlayDate -> LAPSED:", noDateResult.count);

  const staleResult = await prisma.oldCustomer.updateMany({
    where: {
      priority: "FREQUENT",
      lastPlayDate: { lte: new Date(Date.now() - 15 * 24 * 60 * 60 * 1000) },
    },
    data: { priority: "LAPSED" },
  });
  console.log("FREQUENT last play >=15d ago -> LAPSED:", staleResult.count);

  const occasionalResult = await prisma.oldCustomer.updateMany({
    where: { priority: "OCCASIONAL" },
    data: { priority: "LAPSED" },
  });
  console.log("OCCASIONAL -> LAPSED:", occasionalResult.count);

  const after = await prisma.oldCustomer.groupBy({ by: ["priority"], _count: true });
  console.log("After:", after.map((r) => `${r.priority}=${r._count}`).join(", "));
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
