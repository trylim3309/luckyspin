import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { readAllPlayerIds, verifyEpoch } from "@/lib/player-session";

export async function GET(request: NextRequest) {
  try {
    // Any team scope counts: a browser can hold several team sessions at once
    const userId = readAllPlayerIds(request.cookies)[0]?.userId ?? null;
    if (!userId) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        username: true,
        firstName: true,
        lastName: true,
        balance: true,
        totalSpins: true,
        totalWins: true,
        isBlocked: true,
        isOnline: true,
        team: true,
        sessionEpoch: true,
      },
    });

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }
    if (!verifyEpoch(readAllPlayerIds(request.cookies).find((s) => s.userId === user.id)?.tokenEpoch ?? null, user.sessionEpoch)) {
      return NextResponse.json({ error: "Session expired — please log in again" }, { status: 401 });
    }

    if (user.isBlocked) {
      return NextResponse.json({ error: "Account is blocked" }, { status: 403 });
    }

    return NextResponse.json({ user });
  } catch (error) {
    console.error("Auth check error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}