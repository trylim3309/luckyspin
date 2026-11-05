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
      select: { team: true, isBlocked: true, promotionId: true },
    });

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }
    if (user.isBlocked) {
      return NextResponse.json({ error: "Account is blocked" }, { status: 403 });
    }

    const now = new Date();

    // Game-bound accounts can only ever see their own game
    const promotions = await prisma.promotion.findMany({
      where: {
        gameType: { not: null },
        isActive: true,
        isClosed: false,
        ...(user.promotionId
          ? { id: user.promotionId }
          : { team: user.team, startDate: { lte: now }, endDate: { gte: now } }),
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

    return NextResponse.json({ promotions });
  } catch (error) {
    console.error("Active promotions error:", error);
    return NextResponse.json({ error: "Failed to fetch promotions" }, { status: 500 });
  }
}

