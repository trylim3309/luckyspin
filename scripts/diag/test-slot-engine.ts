// One-off engine check for the Slot game's prize pool.
// Runs calculateSpinResult directly against a promotion (no HTTP/auth needed).
// Usage: DATABASE_URL=<local> npx tsx scripts/diag/test-slot-engine.ts <promotionSlug> [rounds]
import { config } from "dotenv";
config({ path: ".env.development.local" });

import { PrismaClient } from "@prisma/client";
import { calculateSpinResult } from "../../src/lib/spin-algorithm";

const prisma = new PrismaClient({ log: ["error", "warn"] });

async function main() {
  const slug = process.argv[2] || "slot-demo";
  const rounds = Number(process.argv[3] || 20);
  const user = await prisma.user.findFirst({ where: { team: "KING88" } });
  if (!user) throw new Error("no user");
  const promotion = await prisma.promotion.findUnique({ where: { slug } });
  if (!promotion) throw new Error(`promotion ${slug} not found`);

  const tally = new Map<string, number>();
  let wins = 0, losses = 0;
  for (let i = 0; i < rounds; i++) {
    const r = await calculateSpinResult({
      userId: user.id,
      userBalance: user.balance,
      promotionId: promotion.id,
      condition: null,
    });
    const label = r.prize ? `${r.prize.name}${r.prize.type === "EMPTY" ? " [EMPTY]" : ""}` : "(no prize)";
    tally.set(label, (tally.get(label) || 0) + 1);
    if (r.isWin) wins++;
    else losses++;
    if (i < 3) console.log(`spin ${i + 1}: "${label}" isWin=${r.isWin} src=${r.resultSource} seg=${r.segmentIndex}`);
  }
  console.log(`\n${rounds} spins on "${slug}": wins=${wins} losses=${losses}`);
  console.log("distribution:", Object.fromEntries([...tally.entries()].sort((a, b) => b[1] - a[1])));
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
