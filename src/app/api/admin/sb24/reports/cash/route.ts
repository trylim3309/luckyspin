// GET: Cash History (cash transactions: deposits/withdrawals) through the
// active isolated agent session. Params: start (YYYY-MM-DD, default today),
// end (defaults to start), trans_type ("D"|"W"), search (provider search_field).
// Requires admin auth + sb24 permission + active agent session (validated
// every request).

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireSb24Admin } from "@/lib/sb24/session";
import { AgentSessionError } from "@/lib/sb24/agent-session-service";
import {
  CashHistoryResult,
  getCashHistory,
} from "@/lib/sb24/report-service";
import { checkRate, trimRateBuckets } from "@/lib/sb24/rate-limit";

function lookupAdmin(id: string) {
  return prisma.adminUser.findUnique({
    where: { id },
    select: { id: true, name: true, role: true, permissions: true, teams: true },
  });
}

export async function GET(req: NextRequest) {
  const guard = await requireSb24Admin(req, { lookupAdmin, permission: "sb24_daily_reports" });
  if (guard.error) return guard.error;
  const { session } = guard;

  try {
    const sp = req.nextUrl.searchParams;
    const start = sp.get("start");
    const end = sp.get("end");
    const transRaw = sp.get("trans_type");
    const transType = transRaw === "D" || transRaw === "W" ? transRaw : undefined;
    const search = sp.get("search") || undefined;

    trimRateBuckets();
    const rate = checkRate(`sb24report:${session.id}`, 30, 60_000);
    if (!rate.ok) {
      return NextResponse.json(
        { error: `Too many report requests — try again in ${rate.retryAfterSec}s` },
        { status: 429 }
      );
    }

    const result: CashHistoryResult = await getCashHistory(
      session.id,
      start,
      end,
      { transType, searchField: search },
      { adminId: session.id, adminName: session.name },
      { startTime: sp.get("start_time"), endTime: sp.get("end_time") }
    );
    return NextResponse.json(result);
  } catch (error: unknown) {
    if (error instanceof AgentSessionError) {
      if (error.code === "INVALID_DATE") {
        return NextResponse.json({ error: error.message, code: error.code }, { status: 400 });
      }
      const status =
        error.code === "MISSING_CONFIG" || error.code === "DISABLED" ? 409 :
        error.code === "FORBIDDEN_TEAM" ? 403 :
        401;
      return NextResponse.json({ error: error.message, code: error.code }, { status });
    }
    console.error("SB24 cash history error:", error);
    return NextResponse.json({ error: "Cash history retrieval failed" }, { status: 500 });
  }
}
