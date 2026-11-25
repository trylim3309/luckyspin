import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET(req: NextRequest) {
  try {
    const adminSession = req.cookies.get("admin_session");
    if (!adminSession) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    let session;
    try {
      session = JSON.parse(Buffer.from(adminSession.value, "base64").toString());
    } catch {
      return NextResponse.json({ error: "Invalid session" }, { status: 401 });
    }

    if (session.type !== "admin") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    // One indexed lookup for the live account fields — the session cookie
    // predates permission/role edits, so DB row values stay authoritative.
    try {
      const u = await prisma.adminUser.findUnique({
        where: { id: session.id },
        select: {
          id: true, name: true, fullName: true, role: true,
          permissions: true, teams: true, isActive: true, photoUrl: true,
        },
      });
      if (u) {
        return NextResponse.json({
          admin: {
            id: u.id,
            name: u.name,
            fullName: u.fullName,
            role: u.role,
            permissions: u.permissions || [],
            teams: u.teams || ["KING88"],
            photoUrl: u.photoUrl ?? null,
          },
        });
      }
    } catch { /* fall back to the cookie values below */ }

    return NextResponse.json({
      admin: {
        id: session.id,
        name: session.name,
        fullName: session.fullName,
        role: session.role,
        permissions: session.permissions || [],
        teams: session.teams || ["KING88"],
        photoUrl: null,
      },
    });
  } catch {
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
