// GET: connection + audit log trail for a team (safe messages only).

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { SB24_TEAMS } from "@/lib/sb24/teams";
import { canAccessTeam, requireSb24Admin } from "@/lib/sb24/session";
import { getTeamLogs } from "@/lib/sb24/config-service";


function lookupAdmin(id: string) {
  return prisma.adminUser.findUnique({
    where: { id },
    select: { role: true, permissions: true, teams: true },
  });
}

export async function GET(req: NextRequest) {
  const guard = await requireSb24Admin(req, { lookupAdmin, permission: "sb24_api_configurations", roleIn: ["ADMIN", "SUPER_ADMIN"] });
  if (guard.error) return guard.error;
  const { session } = guard;

  try {
    const team = req.nextUrl.searchParams.get("team");
    if (!team || !SB24_TEAMS.includes(team)) {
      return NextResponse.json({ error: "A valid existing team is required" }, { status: 400 });
    }
    if (!canAccessTeam(session, team)) {
      return NextResponse.json({ error: "This team is not assigned to your admin account" }, { status: 403 });
    }

    const limit = Number(req.nextUrl.searchParams.get("limit") || 50);
    const logs = await getTeamLogs(team, Number.isFinite(limit) ? limit : 50);
    return NextResponse.json({ logs });
  } catch (error) {
    console.error("SB24 logs error:", error);
    return NextResponse.json({ error: "Failed to load connection logs" }, { status: 500 });
  }
}
