import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const plans = await prisma.saleCommissionPlan.findMany({ orderBy: { createdAt: 'desc' }, take: 6 });
  for (const p of plans) {
    console.log(JSON.stringify({
      title: p.title, isActive: p.isActive, teams: p.teams,
      targetType: p.targetType, targetValue: p.targetValue,
      prizeMode: p.prizeMode, prizeValue: p.prizeValue,
      rank1Prize: p.rank1Prize, rank2Prize: p.rank2Prize, rank3Prize: p.rank3Prize,
      prizeType: p.prizeType, createdAt: p.createdAt,
    }));
  }
  await prisma.$disconnect();
}

main().catch((e) => { console.error(e); process.exit(1); });
