// POST: save one manually-typed Promotion (លំប្រូម៉ូសិន/លុយថែម) entry for the
// Daily Reports ledger. The provider sends no promotion field — these are
// admin bookkeeping values keyed by the provider transaction id, scoped to
// the ACTIVE agent session (team + agentUsername). Value is KHR only, stored
// as whole riel. Sending khr null deletes the entry.

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireSb24Admin } from "@/lib/sb24/session";
import { getActiveSession } from "@/lib/sb24/agent-session-service";
import { AgentSessionError } from "@/lib/sb24/agent-session-service";
import { checkRate, trimRateBuckets } from "@/lib/sb24/rate-limit";

function lookupAdmin(id: string) {
  return prisma.adminUser.findUnique({
    where: { id },
    select: { id: true, name: true, role: true, permissions: true, teams: true },
  });
}

export async function POST(req: NextRequest) {
  const guard = await requireSb24Admin(req, { lookupAdmin, permission: "sb24_daily_reports" });
  if (guard.error) return guard.error;
  const { session } = guard;

  try {
    trimRateBuckets();
    const rate = checkRate(`sb24promotion:${session.id}`, 120, 60_000);
    if (!rate.ok) {
      return NextResponse.json(
        { error: `Too many saves — try again in ${rate.retryAfterSec}s` },
        { status: 429 }
      );
    }

    const body = (await req.json()) as {
      txId?: unknown;
      account?: unknown;
      khr?: unknown;
    };
    const txId = typeof body.txId === "string" ? body.txId.trim() : "";
    if (!txId) {
      return NextResponse.json({ error: "txId is required" }, { status: 400 });
    }
    const account = typeof body.account === "string" ? body.account.trim() : "";
    const khr = typeof body.khr === "number" && Number.isFinite(body.khr) ? Math.round(body.khr) : null;

    const agent = await getActiveSession(session.id);
    if (khr === null) {
      await prisma.sB24Promotion.deleteMany({
        where: { team: agent.team as never, agentUsername: agent.agentUsername, txId },
      });
      return NextResponse.json({ ok: true, deleted: true });
    }

    const data = { khr, account, updatedBy: session.name || "admin" };
    await prisma.sB24Promotion.upsert({
      where: { team_agentUsername_txId: { team: agent.team as never, agentUsername: agent.agentUsername, txId } },
      create: { team: agent.team as never, agentUsername: agent.agentUsername, txId, ...data },
      update: data,
    });
    return NextResponse.json({ ok: true, savedAt: new Date().toISOString() });
  } catch (error: unknown) {
    if (error instanceof AgentSessionError) {
      const status = error.code === "DISABLED" ? 409 : 401;
      return NextResponse.json({ error: error.message, code: error.code }, { status });
    }
    console.error("SB24 promotion save error:", error);
    return NextResponse.json({ error: "Failed to save promotion" }, { status: 500 });
  }
}
