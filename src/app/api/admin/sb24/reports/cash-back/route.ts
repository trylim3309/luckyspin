// GET: Cash Back Report — per-downline ACCOUNT win/lose detail over a date
// range (default: the trailing week ending on the provider's business day
// today). Requires admin auth + sb24 permission + team authorization + an
// active isolated agent session (created by /api/admin/sb24/auth).

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireSb24Admin } from "@/lib/sb24/session";
import { AgentSessionError } from "@/lib/sb24/agent-session-service";
import {
  getAccountDetailReport,
  validateReportRange,
} from "@/lib/sb24/report-service";
import { ExternalVerificationRequiredError } from "@/lib/sb24/client";
import { checkRate, trimRateBuckets } from "@/lib/sb24/rate-limit";

function lookupAdmin(id: string) {
  return prisma.adminUser.findUnique({
    where: { id },
    select: { id: true, name: true, role: true, permissions: true, teams: true },
  });
}

export async function GET(req: NextRequest) {
  const guard = await requireSb24Admin(req, { lookupAdmin, permission: "sb24_cash_back" });
  if (guard.error) return guard.error;
  const { session } = guard;

  try {
    const start = req.nextUrl.searchParams.get("start");
    const end = req.nextUrl.searchParams.get("end");
    const range = validateReportRange(start, end);

    trimRateBuckets();
    const rate = checkRate(`sb24report:${session.id}`, 30, 60_000);
    if (!rate.ok) {
      return NextResponse.json(
        { error: `Too many report requests — try again in ${rate.retryAfterSec}s` },
        { status: 429 }
      );
    }

    const result = await getAccountDetailReport(session.id, range, {
      adminId: session.id,
      adminName: session.name,
    });

    // Map to the flat shape the Cash Back page consumes — provider values
    // carried by their documented names, numbers only coerced when they are
    // actually numeric strings from the provider.
    const rep = result.report;
    const numOr = (v: unknown): number | null =>
      (typeof v === "number" && Number.isFinite(v) ? v
        : typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v)
        : null);
    const rows = (rep?.rows ?? []).map((r, i) => {
      const v = r.values;
      return {
        downUserId: r.id != null ? Number(r.id) : (numOr(v.downUserId) ?? i),
        username: typeof v.username === "string" ? v.username : (r.id != null ? `#${r.id}` : "unknown"),
        role: typeof v.role === "string" ? v.role : "",
        // Provider accountInfo is the operator-set display name (may be null).
        name: typeof v.accountInfo === "string" && v.accountInfo.trim() !== "" ? v.accountInfo.trim() : (typeof v.name === "string" ? v.name : null),
        currency: rep?.currency ?? null,
        betAmount: numOr(v.betAmount),
        validAmount: numOr(v.validAmount),
        amountWin: numOr(v.amountWin),
        // Upline win/lose (the portal's "Upline — Win /Lose" column: c_wl) —
        // the base the Cash Back tiers are computed on, per user 2026-12-29.
        winLoseAmount: numOr(v.c_wl ?? v.cWinLose),
        commission: numOr(v.commission),
      };
    });

    return NextResponse.json({
      state: result.state,
      discrepancy: result.discrepancy,
      fetchedAt: result.fetchedAt,
      team: rep?.team || "",
      agentUsername: rep?.agentUsername || "",
      rangeUsed: range,
      currency: rep?.currency ?? null,
      rows,
      complete: rep?.complete ?? false,
      providerTotals: rep?.totals ?? null,
    });
  } catch (error: unknown) {
    if (error instanceof ExternalVerificationRequiredError) {
      return NextResponse.json(
        { error: error.message, code: "PENDING_VERIFICATION" },
        { status: 503 }
      );
    }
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
    console.error("SB24 account-detail (cash back) error:", error);
    return NextResponse.json({ error: "Report retrieval failed" }, { status: 500 });
  }
}
