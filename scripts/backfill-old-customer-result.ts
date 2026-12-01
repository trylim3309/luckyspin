// One-time result repair for rows stuck before the stop-gap rule went live
// (2026-11-28, commit c048efca): they have a lastPlayDate recorded but the
// result was never transformed — they sit on the OldResult default
// NOT_PLAYED_YET, so the Today follow-up sheet shows an untransformed result.
//
// Rule default when no previous play date is on record: លេងវិញ
// (RETURNED_PLAYER) — src/lib/priority.ts resultForPlayDate.
// Rows where an agent explicitly picked REGULAR/RETURNED are untouched.
//
// DB target: whatever DATABASE_URL is in the environment — CHECK the host
// shown in the output before trusting the result on production.
// Prereq: scripts/sql/old-customer-playdate-chain.sql applied (activity rows
// get a lastPlayDate snapshot column; this repair logs one row per fix).
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const host = process.env.DATABASE_URL ? new URL(process.env.DATABASE_URL).host : "(no DATABASE_URL)";
  console.log("Using DB:", host);

  const before = await prisma.oldCustomer.groupBy({ by: ["result"], _count: true });
  console.log("Before:", before.map((r) => `${r.result}=${r._count}`).join(", "));

  // Stuck: a play date is recorded but the result was never derived
  const stuck = await prisma.oldCustomer.findMany({
    where: { lastPlayDate: { not: null }, result: "NOT_PLAYED_YET" },
    select: { id: true, accountId: true, lastPlayDate: true, name: true, team: true },
  });
  console.log(`Stuck rows (lastPlayDate set, result NOT_PLAYED_YET): ${stuck.length}`);

  if (stuck.length > 0) {
    const res = await prisma.oldCustomer.updateMany({
      where: { lastPlayDate: { not: null }, result: "NOT_PLAYED_YET" },
      data: { result: "RETURNED_PLAYER" },
    });
    console.log("NOT_PLAYED_YET with a lastPlayDate -> RETURNED_PLAYER (លេងវិញ):", res.count);

    // Log the repair so the day-by-day history shows where the change came from
    await prisma.oldCustomerActivity.createMany({
      data: stuck.map((c) => ({
        customerId: c.id,
        accountId: c.accountId,
        customerName: c.name,
        team: c.team as never,
        actor: "backfill-result-repair",
        changed: "result",
        result: "RETURNED_PLAYER",
      })),
    });
    console.log("Repair logged to activity history:", stuck.length);
  }

  const after = await prisma.oldCustomer.groupBy({ by: ["result"], _count: true });
  console.log("After:", after.map((r) => `${r.result}=${r._count}`).join(", "));
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
