import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

const PRIZE_SELECT = {
  id: true,
  name: true,
  description: true,
  imageUrl: true,
  color: true,
  value: true,
  type: true,
  stock: true,
  probability: true,
  displayOrder: true,
} as const;

// Team-aware classic wheel: resolves the logged-in player's own team's
// classic-wheel game promotion and returns its prize pool. Falls back to the
// (retired) global pool only if the team has no classic promotion yet.
export async function GET(req: NextRequest) {
  try {
    const userId = req.cookies.get("spin_user_id")?.value;
    if (!userId) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { team: true, isBlocked: true },
    });
    if (!user || user.isBlocked) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const now = new Date();
    const classic = await prisma.promotion.findFirst({
      where: {
        gameType: "WHEEL",
        team: user.team,
        isActive: true,
        isClosed: false,
        slug: { startsWith: "classic-wheel-" },
        startDate: { lte: now },
        endDate: { gte: now },
      },
      orderBy: { createdAt: "asc" },
      select: { id: true, slug: true, title: true, imageUrl: true },
    });

    if (!classic) {
      // Graceful fallback: global pool (pre-migration behavior)
      const prizes = await prisma.prize.findMany({
        where: { promotionId: null, isActive: true },
        orderBy: { displayOrder: "asc" },
        select: PRIZE_SELECT,
      });
      return NextResponse.json({ promotion: null, prizes });
    }

    const prizes = await prisma.prize.findMany({
      where: { promotionId: classic.id, isActive: true },
      orderBy: { displayOrder: "asc" },
      select: PRIZE_SELECT,
    });

    return NextResponse.json({ promotion: { id: classic.id, slug: classic.slug, title: classic.title, imageUrl: classic.imageUrl }, prizes });
  } catch (error) {
    console.error("Classic prizes error:", error);
    return NextResponse.json({ error: "Failed to fetch prizes" }, { status: 500 });
  }
}
