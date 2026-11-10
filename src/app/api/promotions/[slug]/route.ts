import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { readPlayerSession, verifyEpoch } from "@/lib/player-session";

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
    const session = readPlayerSession(req.cookies, promotion.team);
    const userId = session?.userId ?? null;
    const user = userId
      ? await prisma.user.findUnique({
          where: { id: userId },
          select: { team: true, isBlocked: true, username: true, firstName: true, balance: true, totalSpins: true, totalWins: true, sessionEpoch: true },
        })
      : null;

    const now = new Date();
    const running = promotion.isActive && !promotion.isClosed && promotion.startDate <= now && promotion.endDate >= now;
    const sessionValid =
      !!user &&
      !user.isBlocked &&
      user.team === promotion.team &&
      running &&
      verifyEpoch(session?.tokenEpoch ?? null, user.sessionEpoch);

    // OWN-team session → full data + the session user
    if (sessionValid) {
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
    }

    // Everyone else (other team / no session / blocked) → PUBLIC BROWSING VIEW:
    // meta + prize art only, no player data, no stock/probability leak
    if (!running) {
      return NextResponse.json({ promotion: null, error: "This promotion is not running right now" });
    }
    return NextResponse.json({
      promotion: {
        ...promotion,
        prizes: promotion.prizes.map((p) => ({
          id: p.id, name: p.name, imageUrl: p.imageUrl, color: p.color,
          value: p.value, type: p.type, displayOrder: p.displayOrder,
        })),
      },
      user: null,
      crossTeam: true,
    });
  } catch (error) {
    console.error("Promotion fetch error:", error);
    return NextResponse.json({ error: "Failed to fetch promotion" }, { status: 500 });
  }
}
