// SB24 Verification Results API (លទ្ធផលផ្ទៀងផ្ទាត់) — GET restores the saved
// record + audit for (team, agent, report key); PUT saves manual system
// balances/adjustment and recomputes authoritative results server-side.
// sb24 permission + team access enforced on both operations.

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { canAccessTeam, requireSb24Admin } from "@/lib/sb24/session";
import { SB24_TEAMS } from "@/lib/sb24/teams";
import { loadVerification, saveVerification } from "@/lib/sb24/verification-service";

function lookupAdmin(id: string) {
  return prisma.adminUser.findUnique({
    where: { id },
    select: { id: true, name: true, role: true, permissions: true, teams: true },
  });
}

/** Money units: USD cents, KHR whole riel. Integer inputs only. */
const numOrNull = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? Math.round(n) : null;
};

export async function GET(req: NextRequest) {
  const guard = await requireSb24Admin(req, { lookupAdmin, anyPermission: ["sb24_api_configurations", "sb24_daily_reports", "sb24_cash_back"] });
  if (guard.error) return guard.error;
  const { session } = guard;

  try {
    const sp = req.nextUrl.searchParams;
    const team = sp.get("team");
    const agentUsername = sp.get("agent");
    const reportKey = sp.get("key");
    if (!team || !SB24_TEAMS.includes(team)) {
      return NextResponse.json({ error: "A valid existing team is required" }, { status: 400 });
    }
    if (!canAccessTeam(session, team)) {
      return NextResponse.json({ error: "This team is not assigned to your admin account" }, { status: 403 });
    }
    if (!agentUsername || !reportKey) {
      return NextResponse.json({ saved: null });
    }
    const saved = await loadVerification(team, agentUsername, reportKey);
    return NextResponse.json({ saved });
  } catch (error) {
    console.error("SB24 verification GET error:", error);
    return NextResponse.json({ error: "Failed to load verification" }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  const guard = await requireSb24Admin(req, { lookupAdmin, anyPermission: ["sb24_api_configurations", "sb24_daily_reports", "sb24_cash_back"] });
  if (guard.error) return guard.error;
  const { session } = guard;

  try {
    const body = await req.json();
    const team = body?.team;
    const agentUsername = body?.agentUsername;
    const reportKey = body?.reportKey;
    if (!team || !SB24_TEAMS.includes(team)) {
      return NextResponse.json({ error: "A valid existing team is required" }, { status: 400 });
    }
    if (!canAccessTeam(session, team)) {
      return NextResponse.json({ error: "This team is not assigned to your admin account" }, { status: 403 });
    }
    if (!agentUsername || !reportKey) {
      return NextResponse.json({ error: "agentUsername and reportKey are required" }, { status: 400 });
    }

    // Cross-agent write protection: the agent must match this admin's ACTIVE
    // external reporting session for the team (or SUPER_ADMIN).
    if (session.role !== "SUPER_ADMIN") {
      const active = await prisma.sB24AgentSession.findFirst({
        where: { adminUserId: session.id, team: team as never, status: "ACTIVE", agentUsername },
        select: { id: true },
      });
      if (!active) {
        return NextResponse.json(
          { error: "The agent does not match your active reporting session" },
          { status: 403 }
        );
      }
    }

    const saved = await saveVerification({
      team,
      agentUsername,
      reportKey,
      rangeStart: (body?.rangeStart ?? "").toString(),
      rangeEnd: (body?.rangeEnd ?? "").toString(),
      updatedBy: session.name || session.id,
      adminName: session.name,
      systemOpeningUsd: numOrNull(body?.systemOpeningUsd),
      systemOpeningKhr: numOrNull(body?.systemOpeningKhr),
      systemClosingUsd: numOrNull(body?.systemClosingUsd),
      systemClosingKhr: numOrNull(body?.systemClosingKhr),
      adjustmentUsd: numOrNull(body?.adjustmentUsd),
      adjustmentKhr: numOrNull(body?.adjustmentKhr),
      // report amounts are sent from the CURRENT ledger retrieval; the server
      // recomputes and stores them as the authoritative snapshot
      reportAmountUsd: numOrNull(body?.reportAmountUsd),
      reportAmountKhr: numOrNull(body?.reportAmountKhr),
      reportAvailable: body?.reportAvailable !== false,
      bankAmountUsd: numOrNull(body?.bankAmountUsd),
      bankAmountKhr: numOrNull(body?.bankAmountKhr),
      bankExtraKhr: numOrNull(body?.bankExtraKhr),
      settleType: body?.settleType === "WIN" || body?.settleType === "LOSE" ? body.settleType : null,
      settleUsd: numOrNull(body?.settleUsd),
      settleKhr: numOrNull(body?.settleKhr),
    });

    return NextResponse.json({ saved });
  } catch (error) {
    console.error("SB24 verification PUT error:", error);
    return NextResponse.json({ error: "Failed to save verification" }, { status: 500 });
  }
}
