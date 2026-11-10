import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { readAllPlayerIds, verifyEpoch } from "@/lib/player-session";

// Active lucky-game promotions for the logged-in player's team.
export async function GET(req: NextRequest) {
  try {
    const scopes = readAllPlayerIds(req.cookies);
    if (scopes.length === 0) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    const users = await prisma.user.findMany({
      where: { id: { in: scopes.map((s) => s.userId) }, isBlocked: false },
      select: { id: true, team: true, username: true, firstName: true, sessionEpoch: true },
    })
      // stale sessions (admin logouts / newer logins elsewhere) removed
      .then((rows) =>
        rows.filter((u) =>
          verifyEpoch(
            scopes.find((sc) => sc.userId === u.id)?.tokenEpoch ?? null,
            u.sessionEpoch,
          ),
        ),
      );
    if (users.length === 0) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }
    const teams = [...new Set(users.map((u) => u.team))];

    const now = new Date();

    // Hub shows the live games of EVERY team the browser is signed into
    const promotions = await prisma.promotion.findMany({
      where: {
        gameType: { not: null },
        isActive: true,
        isClosed: false,
        team: { in: teams },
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
        team: { in: teams },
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

    return NextResponse.json({
      promotions,
      upcoming,
      user: users[0]
        ? { id: users[0].id, username: users[0].username, firstName: users[0].firstName, team: users[0].team }
        : null,
      teams,
    });
  } catch (error) {
    console.error("Active promotions error:", error);
    return NextResponse.json({ error: "Failed to fetch promotions" }, { status: 500 });
  }
}

