import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { setPlayerSessionCookies } from "@/lib/player-session";

export async function POST(request: NextRequest) {
  try {
    const { username, password, team: gateTeam } = await request.json();

    if (!username || !password) {
      return NextResponse.json(
        { error: "Username and password are required" },
        { status: 400 }
      );
    }

    const user = await prisma.user.findUnique({
      where: { username },
    });

    if (!user) {
      return NextResponse.json(
        { error: "Invalid credentials" },
        { status: 401 }
      );
    }

    const isValidPassword = await bcrypt.compare(password, user.passwordHash);

    if (!isValidPassword) {
      return NextResponse.json(
        { error: "Invalid credentials" },
        { status: 401 }
      );
    }

    // Branded team login (/login/<slug>): only that team's members may use
    // it. Players are never told about teams — the message stays generic.
    if (gateTeam && user.team !== gateTeam) {
      return NextResponse.json(
        {
          error:
            "You cannot log in from this page. Please use the login link you were given, or contact our support.",
        },
        { status: 403 }
      );
    }

    if (user.isBlocked) {
      return NextResponse.json(
        { error: "Account is blocked" },
        { status: 403 }
      );
    }

    // Create session token; bump the epoch so any older cookie (including
    // other devices) is dead on their next request
    const sessionToken = crypto.randomUUID();

    const updated = await prisma.user.update({
      where: { id: user.id },
      data: { updatedAt: new Date(), isOnline: true, sessionEpoch: { increment: 1 } },
      select: { sessionEpoch: true },
    });

    // Land the player straight on their team's live game (SKY24 → the
    // wheel); fall back to the games hub when the team has none running
    const now = new Date();
    const teamGame = await prisma.promotion.findFirst({
      where: {
        gameType: { not: null },
        team: user.team,
        isActive: true,
        isClosed: false,
        startDate: { lte: now },
        endDate: { gte: now },
      },
      orderBy: { createdAt: "desc" },
      select: { slug: true },
    });

    const response = NextResponse.json({
      success: true,
      redirectTo: teamGame ? `/${teamGame.slug}` : "/games",
      user: {
        id: user.id,
        username: user.username,
        firstName: user.firstName,
        lastName: user.lastName,
        balance: user.balance,
        team: user.team,
      },
    });

    setPlayerSessionCookies(response, user.team, user.id, sessionToken, updated.sessionEpoch);

    return response;
  } catch (error) {
    console.error("Login error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}