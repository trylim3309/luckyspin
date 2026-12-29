// POST: enable/disable a team's SB24 integration (disconnects sessions on disable).

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { SB24_TEAMS } from "@/lib/sb24/teams";
import { canAccessTeam, requireSb24Admin } from "@/lib/sb24/session";
import { setIntegrationEnabled } from "@/lib/sb24/config-service";


function lookupAdmin(id: string) {
  return prisma.adminUser.findUnique({
    where: { id },
    select: { role: true, permissions: true, teams: true },
  });
}

export async function POST(req: NextRequest) {
  const guard = await requireSb24Admin(req, { lookupAdmin, permission: "sb24_api_configurations", roleIn: ["ADMIN", "SUPER_ADMIN"] });
  if (guard.error) return guard.error;
  const { session } = guard;

  try {
    const body = await req.json();
    const team = body?.team;
    const enabled = body?.enabled;
    if (!team || !SB24_TEAMS.includes(team)) {
      return NextResponse.json({ error: "A valid existing team is required" }, { status: 400 });
    }
    if (typeof enabled !== "boolean") {
      return NextResponse.json({ error: "enabled must be true or false" }, { status: 400 });
    }
    if (!canAccessTeam(session, team)) {
      return NextResponse.json({ error: "This team is not assigned to your admin account" }, { status: 403 });
    }

    const config = await setIntegrationEnabled(team, enabled, session.id, session.name);
    return NextResponse.json({ config });
  } catch (error) {
    console.error("SB24 enable/disable error:", error);
    return NextResponse.json({ error: "Failed to update integration status" }, { status: 500 });
  }
}
