import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

// Active lucky-game promotions for the logged-in player's team.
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

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }
    if (user.isBlocked) {
      return NextResponse.json({ error: "Account is blocked" }, { status: 403 });
    }

    const now = new Date();

    // Team separation: players only ever see their own team's games
    const promotions = await prisma.promotion.findMany({
      where: {
        gameType: { not: null },
        isActive: true,
        isClosed: false,
        team: user.team,
        startDate: { lte: now },
        endDate: { gte: now },
      },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        title: true,
        description: true,
        imageUrl: true,
        gameType: true,
        slug: true,
        team: true,
        startDate: true,
        endDate: true,
        _count: { select: { prizes: true, spinResults: true } },
      },
    });

    // Coming-soon games: assigned to this team but not open yet — shown in the
    // hub as non-playable teasers
    const upcoming = await prisma.promotion.findMany({
      where: {
        gameType: { not: null },
        isClosed: false,
        team: user.team,
        isActive: true,
        startDate: { gt: now },
      },
      orderBy: { startDate: "asc" },
      select: {
        id: true,
        title: true,
        description: true,
        imageUrl: true,
        gameType: true,
        slug: true,
        team: true,
        startDate: true,
        endDate: true,
      },
    });

    return NextResponse.json({ promotions, upcoming });
  } catch (error) {
    console.error("Active promotions error:", error);
    return NextResponse.json({ error: "Failed to fetch promotions" }, { status: 500 });
  }
}

