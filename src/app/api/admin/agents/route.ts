import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";

// Agent picker for the customer pages' "All Agents" dropdown.
//
// This is intentionally NOT /api/admin/admin-users: that route is the
// admin-account management list (settings permission). Managers hold the
// customers permission, not settings, and the picker is a read they need —
// so it lives here, scoped to the requester's own teams (global roles see
// all). No manage rights are granted by this endpoint.

function getAdminSession(req: NextRequest) {
  const adminSession = req.cookies.get("admin_session");
  if (!adminSession) return null;
  try {
    return JSON.parse(Buffer.from(adminSession.value, "base64").toString());
  } catch {
    return null;
  }
}

// Roles that work across all teams (see also: sidebar / users route scoping)
const GLOBAL_ROLES = ["SUPER_ADMIN", "ADMIN"];

export async function GET(req: NextRequest) {
  try {
    const session = getAdminSession(req);
    if (!session || session.type !== "admin") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = req.nextUrl;
    const team = searchParams.get("team");
    const isGlobal = GLOBAL_ROLES.includes(session.role || "");
    const sessionTeams: string[] = session.teams || ["KING88"];

    // Must actually be allowed to look at the requested team
    if (team && team !== "all" && !isGlobal && !sessionTeams.includes(team)) {
      return NextResponse.json({ agents: [] });
    }

    const where: Prisma.AdminUserWhereInput = { isActive: true };
    if (team && team !== "all") {
      where.teams = { has: team as never };
    } else if (!isGlobal) {
      where.teams = { hasSome: sessionTeams as never };
    }

    const users = await prisma.adminUser.findMany({
      where,
      select: { id: true, name: true, fullName: true, role: true, teams: true },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({ agents: users });
  } catch (error) {
    console.error("Agents list error:", error);
    return NextResponse.json({ error: "Failed to fetch agents" }, { status: 500 });
  }
}
