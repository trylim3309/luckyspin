import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { readPlayerIdForTeam } from "@/lib/player-session";

// Public game data for a lucky-game promotion: meta + its prize pool.
// Access is checked against the logged-in player's team.
export async function GET(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params;

    const promotion = await prisma.promotion.findUnique({
      where: { slug },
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
        isActive: true,
        isClosed: true,
        prizes: {
          where: { isActive: true },
          orderBy: { displayOrder: "asc" },
          select: {
            id: true,
            name: true,
            imageUrl: true,
            color: true,
            value: true,
            type: true,
            stock: true,
            probability: true,
            displayOrder: true,
          },
        },
      },
    });

    if (!promotion) {
      return NextResponse.json({ error: "Promotion not found" }, { status: 404 });
    }

    // Multi-session: the player identity is THIS promotion's team session
    const userId = readPlayerIdForTeam(req.cookies, promotion.team);
    if (!userId) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { team: true, isBlocked: true, username: true, firstName: true, balance: true, totalSpins: true, totalWins: true },
    });
    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }
    if (user.isBlocked) {
      return NextResponse.json({ error: "Account is blocked" }, { status: 403 });
    }

    const now = new Date();
    if (promotion.team !== user.team) {
      return NextResponse.json({ error: "This promotion is not available for your team" }, { status: 403 });
    }
    if (!promotion.isActive || promotion.isClosed || promotion.startDate > now || promotion.endDate < now) {
      return NextResponse.json({ error: "This promotion is not running right now" }, { status: 400 });
    }

    return NextResponse.json({
      promotion,
      user: {
        id: userId,
        username: user.username,
        firstName: user.firstName,
        team: user.team,
        balance: user.balance,
        totalSpins: user.totalSpins,
        totalWins: user.totalWins,
        isBlocked: user.isBlocked,
      },
    });
  } catch (error) {
    console.error("Promotion fetch error:", error);
    return NextResponse.json({ error: "Failed to fetch promotion" }, { status: 500 });
  }
}
