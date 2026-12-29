// External reporting session management for the Daily Reports page:
// GET — active session info (team, agent, expiry; no secrets),
// DELETE — disconnect: revoke session, clear provider state, cancel context.

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireSb24Admin } from "@/lib/sb24/session";
import {
  AgentSessionError,
  disconnectSession,
  getActiveSession,
} from "@/lib/sb24/agent-session-service";

function lookupAdmin(id: string) {
  return prisma.adminUser.findUnique({
    where: { id },
    select: { role: true, permissions: true, teams: true },
  });
}

export async function GET(req: NextRequest) {
  const guard = await requireSb24Admin(req, { lookupAdmin, anyPermission: ["sb24_daily_reports", "sb24_cash_back"] });
  if (guard.error) return guard.error;
  const { session } = guard;

  try {
    const info = await getActiveSession(session.id);
    // Sanity: the session's team must still be authorized for this admin.
    if (!session.teams.includes(info.team) && session.role !== "SUPER_ADMIN") {
      await disconnectSession(session.id);
      throw new AgentSessionError("Team access changed — disconnected external session", "FORBIDDEN_TEAM");
    }
    return NextResponse.json({ session: info });
  } catch (error: unknown) {
    if (error instanceof AgentSessionError) {
      if (error.code === "NOT_FOUND" || error.code === "EXPIRED") {
        // Normal "waiting for external credentials" state for the form.
        return NextResponse.json({ code: error.code }, { status: 200 });
      }
      const status = error.code === "FORBIDDEN_TEAM" ? 403 : 500;
      return NextResponse.json({ error: error.message, code: error.code }, { status });
    }
    console.error("SB24 session GET error:", error);
    return NextResponse.json({ error: "Failed to load session" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const guard = await requireSb24Admin(req, { lookupAdmin, anyPermission: ["sb24_daily_reports", "sb24_cash_back"] });
  if (guard.error) return guard.error;
  const { session } = guard;

  try {
    await disconnectSession(session.id);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("SB24 session DELETE error:", error);
    return NextResponse.json({ error: "Failed to disconnect" }, { status: 500 });
  }
}
