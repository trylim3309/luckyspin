import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { clearPlayerSessionCookies, clearTeamSessionCookies, playerIdCookie, sessionTokenCookie, PLAYER_TEAMS } from "@/lib/player-session";

export async function POST(request: NextRequest) {
  const { userId, team } = await request.json().catch(() => ({}) as { userId?: string; team?: string });

  const response = NextResponse.json({ success: true });

  if (team && (PLAYER_TEAMS as readonly string[]).includes(team)) {
    // Game-bound logout: clear ONLY this game's team session — other teams'
    // games in the same browser stay signed in. The legacy scratch pair goes
    // too (it would otherwise resurrect the logged-out team's session).
    response.cookies.set(playerIdCookie(team), "", {
      httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", maxAge: 0, path: "/",
    });
    response.cookies.set(sessionTokenCookie(team), "", {
      httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", maxAge: 0, path: "/",
    });
    clearTeamSessionCookies(response);
  } else {
    // Global logout (admin / generic): clear every team session
    // SB24: any external reporting sessions opened by this admin end here,
    // because their isolation is keyed to the local identity.
    try {
      const adminCookie = request.cookies.get("admin_session");
      if (adminCookie) {
        const parsed = JSON.parse(
          Buffer.from(adminCookie.value, "base64").toString()
        ) as { id?: string; type?: string };
        if (parsed.type === "admin" && parsed.id) {
          const { revokeAllForAdmin } = await import("@/lib/sb24/agent-session-service");
          await revokeAllForAdmin(parsed.id);
        }
      }
    } catch {
      // logout continues regardless — never fail a sign-out on this
    }
    response.cookies.set("admin_session", "", {
      httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", maxAge: 0, path: "/",
    });
    clearPlayerSessionCookies(response);
  }

  try {
    if (userId) {
      // Verify user exists and update online status
      const user = await prisma.user
        .findUnique({ where: { id: userId }, select: { id: true } })
        .catch(() => null);

      if (user) {
        await prisma.user
          .update({
            where: { id: userId },
            data: { updatedAt: new Date(), isOnline: false },
          })
          .catch(() => {});
      }
    }
  } catch {
    // Ignore errors - we still want to clear cookies
  }

  return response;
}

/** GET variant so a plain browser link can sign out of everything. */
export async function GET(request: NextRequest) {
  const response = NextResponse.redirect(new URL("/", request.url));
  response.cookies.set("admin_session", "", {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", maxAge: 0, path: "/",
  });
  clearPlayerSessionCookies(response);
  return response;
}
