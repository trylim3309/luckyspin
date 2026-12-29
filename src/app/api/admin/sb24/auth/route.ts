// POST: open an isolated external agent reporting session for a team.
// This is NOT admin authentication — the caller is already signed into the
// admin web; these credentials only ever authenticate with the partner.

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireSb24Admin } from "@/lib/sb24/session";
import {
  AgentSessionError,
  openAgentSession,
  withAuthDedup,
} from "@/lib/sb24/agent-session-service";
import { checkProviderLoginGuard, checkRate, trimRateBuckets } from "@/lib/sb24/rate-limit";

function lookupAdmin(id: string) {
  return prisma.adminUser.findUnique({
    where: { id },
    select: { id: true, name: true, role: true, permissions: true, teams: true, isActive: true },
  });
}

export async function POST(req: NextRequest) {
  const guard = await requireSb24Admin(req, { lookupAdmin, anyPermission: ["sb24_daily_reports", "sb24_cash_back"] });
  if (guard.error) return guard.error;
  const { session } = guard;

  try {
    const body = await req.json();
    const team = body?.team;
    const agentUsername = (body?.agentUsername || "").toString().trim();
    const agentPassword = (body?.agentPassword || "").toString();

    if (!team) {
      return NextResponse.json({ error: "Team is required" }, { status: 400 });
    }
    if (!agentUsername || !agentPassword) {
      return NextResponse.json(
        { error: "External agent username and password are required" },
        { status: 400 }
      );
    }
    // The admin session's authorized teams (checked again inside
    // openAgentSession against the same list — defense in depth).
    if (!session.teams.includes(team)) {
      return NextResponse.json({ error: "This team is not assigned to your admin account" }, { status: 403 });
    }

    trimRateBuckets();
    const rate = checkRate(`sb24auth:${session.id}`, 6, 300_000);
    if (!rate.ok) {
      return NextResponse.json(
        { error: `Too many authentication attempts — try again in ${rate.retryAfterSec}s` },
        { status: 429 }
      );
    }
    // Provider lockout guard: same external account cannot be poked twice
    // within 30s (the portal locks accounts that log in too often).
    const guard = checkProviderLoginGuard(agentUsername);
    if (!guard.ok) {
      return NextResponse.json(
        { error: `Wait ${guard.waitSec}s before trying this external account again` },
        { status: 429 }
      );
    }

    const info = await withAuthDedup(`sb24open:${session.id}:${team}:${agentUsername}`, () =>
      openAgentSession({
        adminUserId: session.id,
        adminName: session.name,
        adminTeams: session.teams,
        team,
        agentUsername,
        agentPassword,
      })
    );

    // Deliberately NOT returning provider tokens/cookies — only the opaque
    // reference id and display fields.
    return NextResponse.json({
      session: {
        id: info.id,
        team: info.team,
        agentUsername: info.agentUsername,
        createdAt: info.createdAt,
        expiresAt: info.expiresAt,
      },
    });
  } catch (error: unknown) {
    if (error instanceof AgentSessionError) {
      const status =
        error.code === "MISSING_CONFIG" || error.code === "DISABLED" ? 409 :
        error.code === "FORBIDDEN_TEAM" ? 403 :
        error.code === "IN_PROGRESS" ? 429 :
        401;
      const message = /login many time/i.test(error.message)
        ? "The provider locked logins for this account — wait a few minutes and try again"
        : error.message;
      return NextResponse.json(
        { error: message, code: error.code },
        { status }
      );
    }
    console.error("SB24 agent auth error:", error);
    return NextResponse.json({ error: "Agent authentication failed" }, { status: 500 });
  }
}
