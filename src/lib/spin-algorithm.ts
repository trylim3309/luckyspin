import { prisma } from "@/lib/prisma";
import { Prize, SpinResult, ResultSource } from "@prisma/client";

interface SpinContext {
  userId: string;
  userBalance: number;
  /** When set, spin uses this promotion's prize pool + its result-control rules */
  promotionId?: string | null;
  condition?: {
    zeroBalanceCanSpin: boolean;
    freeSpinEnabled: boolean;
    maxSpinsPerDay: number;
  } | null;
}

interface SpinResultData {
  prize: CachedPrize | null;
  isWin: boolean;
  resultSource: ResultSource;
  segmentIndex: number;
  message: string;
}

interface WeightedPrize {
  prize: CachedPrize;
  weight: number;
  segmentIndex: number;
}

interface CachedPrize {
  id: string;
  name: string;
  color: string;
  type: string;
  value: number;
  stock: number;
  unlimitedStock: boolean;
  probability: number;
  imageUrl?: string | null;
}

let prizesCache: { data: CachedPrize[]; timestamp: number } | null = null;
const PRIZES_CACHE_TTL = 30000; // 30 seconds

const PRIZE_SELECT = {
  id: true,
  name: true,
  color: true,
  type: true,
  value: true,
  stock: true,
  unlimitedStock: true,
  probability: true,
  imageUrl: true,
} as const;

// Legacy global pool = prizes not attached to any promotion
async function getCachedPrizes(): Promise<CachedPrize[]> {
  const now = Date.now();
  if (prizesCache && (now - prizesCache.timestamp) < PRIZES_CACHE_TTL) {
    return prizesCache.data;
  }

  const prizes = await prisma.prize.findMany({
    where: { isActive: true, promotionId: null },
    orderBy: { displayOrder: "asc" },
    select: PRIZE_SELECT,
  });

  prizesCache = { data: prizes as CachedPrize[], timestamp: now };
  return prizes;
}

async function fetchPrizesForPromotion(promotionId: string): Promise<CachedPrize[]> {
  const prizes = await prisma.prize.findMany({
    where: { isActive: true, promotionId },
    orderBy: { displayOrder: "asc" },
    select: PRIZE_SELECT,
  });
  return prizes as CachedPrize[];
}

// Promotion-scoped rules override the global one for that promotion's spins
async function getEligibleResultControl(
  promotionId: string | null
): Promise<{ forceWin: boolean; forceLose: boolean; forcedPrizeId: string | null; prize: (CachedPrize & { isActive: boolean }) | null } | null> {
  const baseSelect = { include: { prize: true } } as const;
  if (promotionId) {
    const promoRule = await prisma.resultControl.findFirst({
      where: { isActive: true, promotionId },
      orderBy: { createdAt: "desc" },
      ...baseSelect,
    });
    if (promoRule) return promoRule as any;
  }
  const globalRule = await prisma.resultControl.findFirst({
    where: { isActive: true, promotionId: null },
    orderBy: { createdAt: "desc" },
    ...baseSelect,
  });
  return (globalRule as any) ?? null;
}

export async function calculateSpinResult(ctx: SpinContext): Promise<SpinResultData> {
  // Use cached condition if passed from parent, otherwise fetch once
  const condition = ctx.condition || await prisma.spinCondition.findFirst({
    where: { isActive: true },
    orderBy: { createdAt: "desc" },
  });

  if (condition && !condition.zeroBalanceCanSpin && ctx.userBalance <= 0 && !condition.freeSpinEnabled) {
    return {
      prize: null,
      isWin: false,
      resultSource: "RANDOM",
      segmentIndex: -1,
      message: "Insufficient balance",
    };
  }

  // Fetch resultControl and prizes in parallel.
  // Result control scoped to the promotion wins, falling back to the global rule.
  // Per-promotion prize pools skip caching (small, campaign-scoped sets).
  const [resultControl, prizes] = await Promise.all([
    getEligibleResultControl(ctx.promotionId ?? null),
    ctx.promotionId
      ? fetchPrizesForPromotion(ctx.promotionId)
      : getCachedPrizes(),
  ]);

  if (resultControl) {
    if (resultControl.forceWin && resultControl.forcedPrizeId) {
      const prize = resultControl.prize;
      // A promotion-scoped pool only honors forced prizes that belong to it
      const inPool = !ctx.promotionId || prizes.some((p: CachedPrize) => p.id === resultControl.forcedPrizeId);
      if (prize && inPool && prize.isActive && (prize.stock > 0 || prize.unlimitedStock)) {
        return {
          prize,
          isWin: true,
          resultSource: "FORCE_WIN",
          segmentIndex: -1,
          message: `អ្នកទទួលបាន ${prize.name}!`,
        };
      }
    }

    if (resultControl.forceLose) {
      return {
        prize: null,
        isWin: false,
        resultSource: "FORCE_LOSE",
        segmentIndex: -1,
        message: "Better luck next time!",
      };
    }
  }

  if (prizes.length === 0) {
    return {
      prize: null,
      isWin: false,
      resultSource: "RANDOM",
      segmentIndex: -1,
      message: "No prizes available",
    };
  }

  const prizesWithStock = prizes.filter((p: CachedPrize) => p.stock > 0 || p.unlimitedStock);
  if (prizesWithStock.length === 0) {
    return {
      prize: null,
      isWin: false,
      resultSource: "RANDOM",
      segmentIndex: -1,
      message: "No prizes available",
    };
  }

  const totalWeight = prizesWithStock.reduce((sum, p) => sum + p.probability, 0);
  let random = Math.random() * totalWeight;

  // Find segment index in the FULL prizes array (for wheel display)
  for (let i = 0; i < prizesWithStock.length; i++) {
    random -= prizesWithStock[i].probability;
    if (random <= 0) {
      const selectedPrize = prizesWithStock[i];
      // Find actual index in original prizes array for wheel segment
      const originalIndex = prizes.findIndex(p => p.id === selectedPrize.id);
      return {
        prize: selectedPrize,
        isWin: selectedPrize.type !== "EMPTY" && selectedPrize.type !== "NO_WIN",
        resultSource: "RANDOM",
        segmentIndex: originalIndex >= 0 ? originalIndex : i,
        message: selectedPrize.type === "EMPTY" ? "Better luck next time!" : `អ្នកទទួលបាន ${selectedPrize.name}!`,
      };
    }
  }

  // Fallback to first prize
  const firstIndex = prizes.findIndex(p => p.id === prizesWithStock[0].id);
  return {
    prize: prizesWithStock[0],
    isWin: prizesWithStock[0].type !== "EMPTY",
    resultSource: "RANDOM",
    segmentIndex: firstIndex >= 0 ? firstIndex : 0,
    message: `អ្នកទទួលបាន ${prizesWithStock[0].name}!`,
  };
}

export async function recordSpinResult(
  tx: any,
  data: {
    userId: string;
    prizeId: string | null;
    isWin: boolean;
    resultSource: string;
    ipAddress: string;
    userAgent: string | null;
  }
): Promise<void> {
  await tx.spinResult.create({ data });
}

export async function updatePrizeStock(prizeId: string, unlimitedStock?: boolean): Promise<void> {
  if (!unlimitedStock) {
    await prisma.prize.update({
      where: { id: prizeId },
      data: { stock: { decrement: 1 } },
    });
  }
}

export async function incrementDailySpinCount(userId: string): Promise<void> {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  await prisma.dailySpinCount.upsert({
    where: { userId_date: { userId, date: today } },
    update: { spinCount: { increment: 1 } },
    create: { userId, date: today, spinCount: 1 },
  });
}