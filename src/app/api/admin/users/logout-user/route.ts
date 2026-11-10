import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
type AdminSession = { role: string; teams: string[]; [key: string]: unknown };

function getAdminSessionCookie(req: NextRequest): AdminSession | null {
  const adminSession = req.cookies.get("admin_session");
  if (!adminSession) return null;
  try {
    return JSON.parse(Buffer.from(adminSession.value, "base64").toString());
  } catch {
    return null;
  }
}

/**
 * Admin "logout user": flags the player OFFLINE (their online presence
 * disappears from admin views immediately).
 *
 * Player sessions are cookie-based, so this is presence-level, not a hard
 * token kill — a true forced logout needs per-user session epochs (planned).
 * The admin's own session is never touched (the old shared-logout bug).
 */
export async function POST(req: NextRequest) {
  try {
    const session = getAdminSessionCookie(req);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { userId } = await req.json();
    if (!userId) {
      return NextResponse.json({ error: "User ID required" }, { status: 400 });
    }

    // AGENT/TEAM_LEADER scope restriction follows the users API pattern
    if (!["SUPER_ADMIN", "ADMIN", "MANAGER"].includes(session.role)) {
      const target = await prisma.user.findUnique({
        where: { id: userId },
        select: { team: true },
      });
      if (!target) return NextResponse.json({ error: "User not found" }, { status: 404 });
      if (!(session.teams ?? []).includes(target.team)) {
        return NextResponse.json({ error: "User is outside your teams" }, { status: 403 });
      }
    }

    const user = await prisma.user.update({
      where: { id: userId },
      data: {
        isOnline: false,
        sessionEpoch: { increment: 1 },
        updatedAt: new Date(),
      },
      select: { id: true, firstName: true, isOnline: true, team: true },
    });

    return NextResponse.json({ success: true, user });
  } catch (error) {
    console.error("Admin logout-user error:", error);
    return NextResponse.json({ error: "Failed to log out user" }, { status: 500 });
  }
}
