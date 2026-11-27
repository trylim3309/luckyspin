import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();
try {
  const promos = await prisma.promotion.findMany({
    where: { gameType: 'SLOT' },
    select: { id: true, name: true, isActive: true, startDate: true, endDate: true, teamId: true, updatedAt: true },
  });
  for (const p of promos) console.log(JSON.stringify(p));
  const counts = await prisma.promotion.groupBy({ by: ['gameType'], _count: true, where: {} });
  for (const c of counts) console.log('gameType', c.gameType, ':', c._count);
} finally { await prisma.$disconnect(); }
