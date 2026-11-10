import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { readPlayerSession, verifyEpoch } from "@/lib/player-session";
import { readAnyPlayerId, readPlayerIdForTeam } from "@/lib/player-session";

export async function GET(req: NextRequest) {
  try {
    const promotionSlug = req.nextUrl.searchParams.get("promotion");
    let userId: string | null = null;
    let tokenEpoch: number | null = null;
    if (promotionSlug) {
      const promoTeam = await prisma.promotion.findUnique({
        where: { slug: promotionSlug },
        select: { team: true },
      });
      const scoped = readPlayerSession(req.cookies, promoTeam?.team);
      if (scoped) { userId = scoped.userId; tokenEpoch = scoped.tokenEpoch; }
    }
    if (!userId) {
      const any = readPlayerSession(req.cookies, null);
      if (any) { userId = any.userId; tokenEpoch = any.tokenEpoch; }
    }
    if (!userId) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    // Budget source: explicit ?promotion= param (team game), else the
    // global active condition.
    let promotionConditionId: string | null | undefined;
    if (promotionSlug) {
      const promo = await prisma.promotion.findUnique({
        where: { slug: promotionSlug },
        select: { spinConditionId: true },
      });
      promotionConditionId = promo?.spinConditionId;
    }

    const [dailySpin, legacyCondition, promoCondition, user, totalSpinCount] = await Promise.all([
      prisma.dailySpinCount.findUnique({
        where: { userId_date: { userId, date: today } },
        select: { spinCount: true },
      }),
      prisma.spinCondition.findFirst({
        where: { isActive: true },
        orderBy: { createdAt: "desc" },
      }),
      promotionConditionId
        ? prisma.spinCondition.findFirst({ where: { id: promotionConditionId, isActive: true } })
        : Promise.resolve(null),
      prisma.user.findUnique({
        where: { id: userId },
        select: { totalSpins: true, sessionEpoch: true },
      }),
      prisma.spinResult.count({ where: { userId } }),
    ]);

    // stale session (admin logout / newer login) → not authenticated
    if (user && !verifyEpoch(tokenEpoch, user.sessionEpoch)) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    const condition = promoCondition || legacyCondition;

    const usedToday = dailySpin?.spinCount || 0;
    let remaining: number;
    let maxSpins: number;

    if (!condition) {
      remaining = Infinity;
      maxSpins = 0;
    } else if (condition.spinType === "FIXED") {
      // FIXED: use user's totalSpins (what admin deposited)
      maxSpins = user?.totalSpins || 0;
      remaining = maxSpins;
    } else {
      maxSpins = condition.maxSpinsPerDay;
      if (condition.maxSpinsPerDay === 0) {
        remaining = 0;
      } else {
        remaining = Math.max(0, condition.maxSpinsPerDay - usedToday);
      }
    }

    return NextResponse.json({
      remaining,
      usedToday,
      spinType: condition?.spinType || "FIXED",
      maxSpins,
    });
  } catch (error) {
    console.error("Remaining error:", error);
    return NextResponse.json({ error: "Failed to fetch remaining" }, { status: 500 });
  }
}
