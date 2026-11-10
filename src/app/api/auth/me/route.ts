import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { readAllPlayerIds, readAnyPlayerId } from "@/lib/player-session";

export async function GET(request: NextRequest) {
  try {
    const userId = readAnyPlayerId(request.cookies);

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
      },
    });

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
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