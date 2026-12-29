// POST: run a live connection test for a team (SSRF-safe reachability probe).

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { SB24_TEAMS } from "@/lib/sb24/teams";
import { canAccessTeam, requireSb24Admin } from "@/lib/sb24/session";
import { testConnection } from "@/lib/sb24/config-service";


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
    const { team } = await req.json();
    if (!team || !SB24_TEAMS.includes(team)) {
      return NextResponse.json({ error: "A valid existing team is required" }, { status: 400 });
    }
    if (!canAccessTeam(session, team)) {
      return NextResponse.json({ error: "This team is not assigned to your admin account" }, { status: 403 });
    }

    const result = await testConnection(team);
    return NextResponse.json({ result, team });
  } catch (error) {
    console.error("SB24 test-connection error:", error);
    return NextResponse.json({ error: "Connection test failed" }, { status: 500 });
  }
}
