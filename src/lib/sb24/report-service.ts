// SB24 Daily Reporting Service — retrieval, validation, reconciliation.
//
// A report is only ever produced by fetchDailyReport (client.ts), which is
// blocked until the provider verifies its reporting endpoint + response
// schema. This service never fabricates values: zero-value rows are only
// zero when the provider said so, incomplete reports are flagged (not
// silently padded), and summary totals are reconciled against row sums.

import { prisma } from "@/lib/prisma";
import { NormalizedDailyReport, NormalizedCashHistory, CashHistoryFilters } from "@/lib/sb24/client";
import { TEAM_BANK_IN } from "@/lib/sb24/teams";
import {
  AgentSessionError,
  getActiveSession,
} from "@/lib/sb24/agent-session-service";
import { tryDecryptSecret } from "@/lib/sb24/crypto";
import { logConnection } from "@/lib/sb24/config-service";

export type ReportState =
  | "VALID"
  | "VALID_ZERO" // provider returned a structurally complete empty/zero day
  | "EMPTY"
  | "INCOMPLETE"
  | "DISCREPANCY"; // totals mismatch row sums — shown with a warning

export interface DailyReportResult {
  state: ReportState;
  report: NormalizedDailyReport | null;
  /** Human-safe discrepancy note when state === "DISCREPANCY". */
  discrepancy?: string;
  fetchedAt: string;
}

/** Date-only string (yyyy-mm-dd) validation; provider business-day rules are enforced at retrieval. */
export function validateReportDate(raw: string | null): string {
  if (!raw) {
    // Default: today, by the provider's reporting timezone (Asia/Phnom
    // Penh, UTC+7 — the operating timezone of the partner platform).
    const d = new Date(Date.now() + 7 * 60 * 60 * 1000);
    return d.toISOString().slice(0, 10);
  }
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (!m) throw new AgentSessionError("Invalid report date format (use YYYY-MM-DD)", "INVALID_DATE");
  const d = new Date(raw + "T00:00:00Z");
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== raw) {
    throw new AgentSessionError("Invalid report date", "INVALID_DATE");
  }
  // No future daily reports unless the provider documents support.
  const providerToday = new Date(Date.now() + 7 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);
  if (raw > providerToday) {
    throw new AgentSessionError(
      `Report date ${raw} is in the future (provider business day: ${providerToday})`,
      "INVALID_DATE"
    );
  }
  return raw;
}

const RANGE_MAX_DAYS = 92;

/**
 * Validate a [start, end] business-day range for range reports (Cash Back /
 * account detail). Defaults to the trailing 7 days ending on the provider's
 * business day today; future days and ranges beyond 92 days are rejected.
 */
export function validateReportRange(
  rawStart: string | null,
  rawEnd: string | null
): { start: string; end: string } {
  const providerToday = new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
  let end = rawEnd == null || rawEnd.trim() === "" ? providerToday : validateReportDate(rawEnd);
  let start = rawStart == null || rawStart.trim() === ""
    ? new Date(new Date(providerToday + "T00:00:00Z").getTime() - 6 * 86_400_000).toISOString().slice(0, 10)
    : validateReportDate(rawStart);
  if (start > end) throw new AgentSessionError("Report start must not be after end", "INVALID_DATE");
  if (new Date(end + "T00:00:00Z").getTime() - new Date(start + "T00:00:00Z").getTime() > (RANGE_MAX_DAYS - 1) * 86_400_000) {
    throw new AgentSessionError(`Report range is limited to ${RANGE_MAX_DAYS} days`, "INVALID_DATE");
  }
  return { start, end };
}

/**
 * Cash Back Report: per-downline ACCOUNT win/lose detail over a date RANGE
 * (the provider's accountWinLoseDetail endpoint). Same isolated-session
 * guarantees as getDailyReport; same honest classification of the result.
 */
export async function getAccountDetailReport(
  adminUserId: string,
  range: { start: string; end: string },
  actorInfo?: { adminId: string; adminName: string }
): Promise<DailyReportResult> {
  const session = await getActiveSession(adminUserId);

  const cfg = await prisma.sB24Config.findUnique({ where: { team: session.team as never } });
  if (!cfg || !cfg.serverUrl) {
    throw new AgentSessionError("This team has no SB24 API configuration", "MISSING_CONFIG");
  }

  const client = await import("@/lib/sb24/client");

  const sessionRow = await prisma.sB24AgentSession.findUnique({
    where: { id: session.id },
    select: { providerState: true },
  });
  // Undecryptable blob (e.g. a session synced from another environment)
  // must behave exactly like an expired session — re-login fixes it.
  const providerState = tryDecryptSecret(sessionRow?.providerState ?? null);

  let report: NormalizedDailyReport;
  try {
    report = await client.fetchAccountDetailReport(
      { serverUrl: cfg.serverUrl, reportEndpoint: cfg.reportEndpoint, timeoutMs: cfg.timeoutMs },
      { providerState, agentUsername: session.agentUsername },
      range.start,
      range.end
    );
  } catch (e: unknown) {
    if (e instanceof Error && e.name === "SB24SessionExpiredError") {
      await prisma.sB24AgentSession.update({
        where: { id: session.id },
        data: { status: "EXPIRED", revokedAt: new Date(), revokedReason: "EXPIRED", providerState: null },
      });
      if (cfg) {
        await logConnection({
          configId: cfg.id,
          team: session.team,
          adminId: actorInfo?.adminId,
          adminName: actorInfo?.adminName,
          action: "REPORT",
          status: "SESSION_EXPIRED",
          message: "Provider BFF session ended — agent must re-authenticate (cash back report)",
        });
      }
      throw new AgentSessionError(
        "External SB24 session expired — please sign in again",
        "EXPIRED"
      );
    }
    const message = e instanceof Error ? e.message : "Account detail report failed";
    if (cfg) {
      await logConnection({
        configId: cfg.id,
        team: session.team,
        adminId: actorInfo?.adminId,
        adminName: actorInfo?.adminName,
        action: "REPORT",
        status: "FAIL",
        message: message.slice(0, 300),
      });
    }
    throw new AgentSessionError(message, "AUTH_FAILED");
  }

  await prisma.sB24AgentSession.update({
    where: { id: session.id },
    data: { lastUsedAt: new Date() },
  });

  report.team = session.team;

  if (cfg) {
    await logConnection({
      configId: cfg.id,
      team: session.team,
      adminId: actorInfo?.adminId,
      adminName: actorInfo?.adminName,
      action: "REPORT",
      status: "OK",
      message: `Account detail (cash back) ${range.start} → ${range.end}${report.complete ? "" : " (INCOMPLETE per provider)"} for ${session.agentUsername}`,
    });
  }

  return classify(report);
}

/**
 * Retrieve the daily report through the active isolated agent session.
 * Only the session's own agent + team + pinned configVersion are used —
 * cross-agent/cross-team leakage is structurally impossible because the
 * provider call carries exactly this session's state, and the admin
 * authorization was already checked when opening the session.
 */
export async function getDailyReport(
  adminUserId: string,
  reportDate: string,
  actorInfo?: { adminId: string; adminName: string }
): Promise<DailyReportResult> {
  const session = await getActiveSession(adminUserId);

  const cfg = await prisma.sB24Config.findUnique({ where: { team: session.team as never } });
  if (!cfg || !cfg.serverUrl) {
    throw new AgentSessionError("This team has no SB24 API configuration", "MISSING_CONFIG");
  }

  const client = await import("@/lib/sb24/client");

  // providerState is the encrypted provider session blob for THIS isolated
  // session; it is decrypted only here, server-side, and never returned.
  const sessionRow = await prisma.sB24AgentSession.findUnique({
    where: { id: session.id },
    select: { providerState: true },
  });
  // Undecryptable blob (e.g. a session synced from another environment)
  // must behave exactly like an expired session — re-login fixes it.
  const providerState = tryDecryptSecret(sessionRow?.providerState ?? null);

  let report: NormalizedDailyReport;
  try {
    report = await client.fetchDailyReport(
      { serverUrl: cfg.serverUrl, reportEndpoint: cfg.reportEndpoint, timeoutMs: cfg.timeoutMs },
      { providerState, agentUsername: session.agentUsername },
      reportDate
    );
  } catch (e: unknown) {
    // Expired provider session: revoke the local session so the next call
    // returns to the credential form instead of retrying a dead session.
    if (e instanceof Error && e.name === "SB24SessionExpiredError") {
      await prisma.sB24AgentSession.update({
        where: { id: session.id },
        data: { status: "EXPIRED", revokedAt: new Date(), revokedReason: "EXPIRED", providerState: null },
      });
      if (cfg) {
        await logConnection({
          configId: cfg.id,
          team: session.team,
          adminId: actorInfo?.adminId,
          adminName: actorInfo?.adminName,
          action: "REPORT",
          status: "SESSION_EXPIRED",
          message: "Provider BFF session ended — agent must re-authenticate",
        });
      }
      throw new AgentSessionError(
        "External SB24 session expired — please sign in again",
        "EXPIRED"
      );
    }
    const message = e instanceof Error ? e.message : "Report retrieval failed";
    if (cfg) {
      await logConnection({
        configId: cfg.id,
        team: session.team,
        adminId: actorInfo?.adminId,
        adminName: actorInfo?.adminName,
        action: "REPORT",
        status: "FAIL",
        message: message.slice(0, 300),
      });
    }
    throw new AgentSessionError(message, "AUTH_FAILED");
  }

  await prisma.sB24AgentSession.update({
    where: { id: session.id },
    data: { lastUsedAt: new Date() },
  });

  if (cfg) {
    await logConnection({
      configId: cfg.id,
      team: session.team,
      adminId: actorInfo?.adminId,
      adminName: actorInfo?.adminName,
      action: "REPORT",
      status: "OK",
      message: `Daily report ${reportDate}${report.complete ? "" : " (INCOMPLETE per provider)"} for ${session.agentUsername}`,
    });
  }

  return classify(report);
}

/**
 * Validate the normalized report and classify its state. Totals the provider
 * reports are compared to row sums WITHOUT ever modifying financial values;
 * a mismatch is surfaced as DISCREPANCY with a safe note.
 */
function classify(report: NormalizedDailyReport): DailyReportResult {
  const fetchedAt = report.retrievedAt.toISOString();

  const complete = report.complete;
  const hasRows = report.rows.length > 0;
  const zeroCells =
    report.rows.length > 0 &&
    report.rows.every(
      (r) => Object.entries(r.values).every(([, v]) => v === null || v === 0 || v === "0" || v === "")
    );

  if (!complete) {
    return { state: "INCOMPLETE", report, fetchedAt };
  }
  if (!hasRows) {
    return { state: "EMPTY", report, fetchedAt };
  }
  if (zeroCells) {
    return { state: "VALID_ZERO", report, fetchedAt };
  }

  // Reconcile every provider total against the sum of that field's row values
  // (only for truly numeric fields; provider-declared null totals are skipped
  // — we do not treat missing values as zero without verified semantics).
  const numericFields = new Set<string>();
  for (const row of report.rows) {
    for (const [k, v] of Object.entries(row.values)) {
      if (typeof v === "number") numericFields.add(k);
    }
  }
  const mismatches: string[] = [];
  for (const [key, total] of Object.entries(report.totals)) {
    if (total === null || total === undefined || !numericFields.has(key)) continue;
    const rowSum = report.rows.reduce(
      (acc, r) => acc + (typeof r.values[key] === "number" ? (r.values[key] as number) : 0),
      0
    );
    // 0.01 tolerance for rounding at 2-dp precision; precision beyond that
    // stays untouched (no forced rounding of financial values).
    if (Math.abs(rowSum - Number(total)) > 0.011) {
      mismatches.push(`${key}: rows ${rowSum.toFixed(2)} vs provider total ${Number(total).toFixed(2)}`);
    }
  }

  if (mismatches.length > 0) {
    return {
      state: "DISCREPANCY",
      report,
      discrepancy: `Totals do not match row sums (${mismatches.join("; ")}). Values are shown exactly as the provider sent them — re-fetch or report this to the partner if it persists.`,
      fetchedAt,
    };
  }

  return { state: "VALID", report, fetchedAt };
}

// ---------------------------------------------------------------------------
// Daily ledger (របាយការណ៍ចំណូលប្រចាំថ្ងៃ): Excel-style per-customer report
// ---------------------------------------------------------------------------

export async function getCashLedger(
  adminUserId: string,
  startRaw: string | null,
  endRaw: string | null,
  filters: CashHistoryFilters = {},
  actorInfo?: { adminId: string; adminName: string },
  times: { startTime?: string | null; endTime?: string | null } = {}
) {
  const { KHMER_TITLE } = await import("@/lib/sb24/ledger-service");
  const range = parseRange(startRaw, endRaw, times.startTime ?? null, times.endTime ?? null);
  const session = await getActiveSession(adminUserId);
  const cfg = await prisma.sB24Config.findUnique({ where: { team: session.team as never } });
  if (!cfg || !cfg.serverUrl) {
    throw new AgentSessionError("This team has no SB24 API configuration", "MISSING_CONFIG");
  }

  const client = await import("@/lib/sb24/client");
  const sessionRow = await prisma.sB24AgentSession.findUnique({
    where: { id: session.id },
    select: { providerState: true },
  });
  // Undecryptable blob (e.g. a session synced from another environment)
  // must behave exactly like an expired session — re-login fixes it.
  const providerState = tryDecryptSecret(sessionRow?.providerState ?? null);

  let source;
  try {
    source = await client.fetchLedgerSource(
      { serverUrl: cfg.serverUrl, timeoutMs: cfg.timeoutMs },
      { providerState, agentUsername: session.agentUsername },
      range,
      filters
    );
  } catch (e: unknown) {
    if (e instanceof Error && e.name === "SB24SessionExpiredError") {
      await prisma.sB24AgentSession.update({
        where: { id: session.id },
        data: { status: "EXPIRED", revokedAt: new Date(), revokedReason: "EXPIRED", providerState: null },
      });
      if (cfg) {
        await logConnection({
          configId: cfg.id,
          team: session.team,
          adminId: actorInfo?.adminId,
          adminName: actorInfo?.adminName,
          action: "REPORT",
          status: "SESSION_EXPIRED",
          message: "Provider BFF session ended — agent must re-authenticate",
        });
      }
      throw new AgentSessionError("External SB24 session expired — please sign in again", "EXPIRED");
    }
    const message = e instanceof Error ? e.message : "Report retrieval failed";
    if (cfg) {
      await logConnection({
        configId: cfg.id,
        team: session.team,
        adminId: actorInfo?.adminId,
        adminName: actorInfo?.adminName,
        action: "REPORT",
        status: "FAIL",
        message: message.slice(0, 300),
      });
    }
    throw new AgentSessionError(message, "AUTH_FAILED");
  }

  await prisma.sB24AgentSession.update({
    where: { id: session.id },
    data: { lastUsedAt: new Date() },
  });

  const ledger = await import("@/lib/sb24/ledger-service");
  // Names come from the PROVIDER (downline accountInfo), not the admin
  // database — same source the partner portal displays. Best-effort: if the
  // provider account list is unavailable the Name column stays blank, never
  // invented and never filled from elsewhere.
  const { serverUrl, timeoutMs } = cfg;

  let localNames = new Map<string, string>();
  try {
    localNames = await client.fetchDownlineNames(
      { serverUrl, timeoutMs },
      { providerState, agentUsername: session.agentUsername }
    );
  } catch {
    // downline list unavailable → names blank; report values still exact
  }
  const { rows, totals, fxRateUsed } = ledger.buildLedgerFromTransactions(
    source.rows,
    source.currencies,
    localNames,
    TEAM_BANK_IN[session.team] ?? ""
  );

  // Promotion / លុយថែម: admin-typed manual entries (KHR only, whole riel),
  // keyed by the provider transaction id. The provider sends no promotion
  // field — these are bookkeeping-only values, shown only when saved.
  // Untyped rows stay blank.
  try {
    const { WATER_TX_ID } = ledger;
    const ids = [...rows.map((r) => r.txId).filter((id): id is string => !!id), WATER_TX_ID];
    const saved = ids.length
      ? await prisma.sB24Promotion.findMany({
          where: { team: session.team as never, agentUsername: session.agentUsername, txId: { in: ids } },
          select: { txId: true, account: true, khr: true },
        })
      : [];
    const byTx = new Map(saved.map((p) => [p.txId, p]));
    for (const r of rows) {
      if (!r.txId) continue;
      const p = byTx.get(r.txId);
      if (!p) continue;
      r.promotion = p.khr ?? null;
    }
    // Default manual row: លុយទឹក (water money) — no provider amounts, only the
    // Promotion amount is entered (bookkeeping subtracted via the promotion
    // totals). Always present at the bottom of the report.
    const water = saved.find((p) => p.txId === WATER_TX_ID);
    rows.push({
      txId: WATER_TX_ID,
      account: "លុយទឹក",
      name: "លុយទឹក",
      bankIn: "",
      firstTime: null,
      lastTime: null,
      deposit: { USD: null, KHR: null },
      withdraw: { USD: null, KHR: null },
      net: { USD: null, KHR: null },
      promotion: water?.khr ?? null,
      txCount: 0,
      channels: [],
    });
  } catch {
    // promotion storage unavailable → cells stay blank; ledger values intact
  }

  // Verification balances (របាយការណ៍ផ្ទៀងផ្ទាត់): the provider's own balance
  // history within the range — opening = oldBalance of the FIRST movement,
  // closing = newBalance of the LAST movement, per currency; USD side derived
  // via the provider's explicit exchange rate only. Missing rows → null.
  let balanceBook: { opening: { USD: number | null; KHR: number | null }; closing: { USD: number | null; KHR: number | null } } | null = null;
  try {
    const book = await client.fetchBalanceBook(
      { serverUrl: cfg.serverUrl, timeoutMs: cfg.timeoutMs },
      { providerState },
      range
    );
    const byName = (n: string) => book.perCurrency.find((c) => c.currency.toUpperCase() === n.toUpperCase()) ?? null;
    const khrBook = byName("KHR");
    const usdBook = byName("USD");
    // USD only from an actual USD balance book — no FX derivation (blank when absent).
    balanceBook = {
      opening: {
        USD: usdBook?.opening ?? null,
        KHR: khrBook?.opening ?? null,
      },
      closing: {
        USD: usdBook?.closing ?? null,
        KHR: khrBook?.closing ?? null,
      },
    };
  } catch {
    balanceBook = null; // balance book unavailable → verification stays manual
  }

  if (cfg) {
    await logConnection({
      configId: cfg.id,
      team: session.team,
      adminId: actorInfo?.adminId,
      adminName: actorInfo?.adminName,
      action: "REPORT",
      status: "OK",
      message: `Daily ledger ${range.start}${range.startTime ? " " + range.startTime : ""}${range.end !== range.start ? ` → ${range.end}` : ""}${range.endTime ? " " + range.endTime : ""}${source.complete ? "" : " (INCOMPLETE per provider)"} — ${rows.length} transactions for ${session.agentUsername}`,
    });
  }

  return {
    title: KHMER_TITLE,
    state: source.rows.length === 0 ? "EMPTY" : source.complete ? "VALID" : "INCOMPLETE",
    team: session.team,
    agentUsername: session.agentUsername,
    rangeUsed: { start: range.start, end: range.end, startTime: range.startTime ?? null, endTime: range.endTime ?? null },
    currency: currenciesLabel(source.currencies),
    fxRateUsed,
    rows,
    totals,
    complete: source.complete,
    providerTotals: source.providerTotals,
    balanceBook,
    fetchedAt: new Date().toISOString(),
  } as {
    title: string; state: "VALID" | "EMPTY" | "INCOMPLETE"; team: string; agentUsername: string;
    rangeUsed: { start: string; end: string; startTime: string | null; endTime: string | null };
    currency: string; fxRateUsed: { from: string; to: string; rate: number } | null;
    rows: import("@/lib/sb24/ledger-service").LedgerRow[];
    totals: import("@/lib/sb24/ledger-service").LedgerRow;
    complete: boolean;
    providerTotals: { deposit: number | null; withdraw: number | null } | null;
    balanceBook: { opening: { USD: number | null; KHR: number | null }; closing: { USD: number | null; KHR: number | null } } | null;
    fetchedAt: string;
  };
}

function currenciesLabel(currencies: { name: string }[]): string {
  return currencies.map((c) => c.name).join(" / ") || "—";
}

export interface CashHistoryResult {
  state: ReportState;
  report: NormalizedCashHistory | null;
  discrepancy?: string;
  fetchedAt: string;
}

function parseRange(
  startRaw: string | null,
  endRaw: string | null,
  startTimeRaw: string | null,
  endTimeRaw: string | null
): { start: string; end: string; startTime?: string; endTime?: string } {
  const providerToday = new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const valid = (raw: string | null): string => {
    if (!raw) return providerToday;
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
    if (!m) throw new AgentSessionError("Invalid date format (use YYYY-MM-DD)", "INVALID_DATE");
    const d = new Date(raw + "T00:00:00Z");
    if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== raw) {
      throw new AgentSessionError("Invalid date", "INVALID_DATE");
    }
    if (raw > providerToday) {
      throw new AgentSessionError(`Date ${raw} is in the future (provider business day: ${providerToday})`, "INVALID_DATE");
    }
    return raw;
  };
  const validTime = (raw: string | null): string | undefined => {
    if (!raw) return undefined;
    const m = /^\d{1,2}:\d{2}(?::\d{2})?$/.exec(raw);
    if (!m) throw new AgentSessionError("Invalid time format (use HH:mm or HH:mm:ss)", "INVALID_DATE");
    return raw;
  };
  const start = valid(startRaw);
  const end = valid(endRaw);
  const startTime = validTime(startTimeRaw);
  const endTime = validTime(endTimeRaw);
  if (end < start) throw new AgentSessionError("End must be on or after the start date", "INVALID_DATE");
  if (start === end && startTime && endTime && startTime > endTime) {
    throw new AgentSessionError("End time must be at or after the start time", "INVALID_DATE");
  }
  return { start, end, startTime, endTime };
}

/** Retrieve the Cash History (cash transactions) through the active agent session. */
export async function getCashHistory(
  adminUserId: string,
  startRaw: string | null,
  endRaw: string | null,
  filters: CashHistoryFilters = {},
  actorInfo?: { adminId: string; adminName: string },
  times: { startTime?: string | null; endTime?: string | null } = {}
): Promise<CashHistoryResult> {
  const range = parseRange(
    startRaw,
    endRaw,
    times.startTime ?? null,
    times.endTime ?? null
  );
  const session = await getActiveSession(adminUserId);

  const cfg = await prisma.sB24Config.findUnique({ where: { team: session.team as never } });
  if (!cfg || !cfg.serverUrl) {
    throw new AgentSessionError("This team has no SB24 API configuration", "MISSING_CONFIG");
  }

  const client = await import("@/lib/sb24/client");

  const sessionRow = await prisma.sB24AgentSession.findUnique({
    where: { id: session.id },
    select: { providerState: true },
  });
  // Undecryptable blob (e.g. a session synced from another environment)
  // must behave exactly like an expired session — re-login fixes it.
  const providerState = tryDecryptSecret(sessionRow?.providerState ?? null);

  let report: NormalizedCashHistory;
  try {
    report = await client.fetchCashHistory(
      { serverUrl: cfg.serverUrl, timeoutMs: cfg.timeoutMs },
      { providerState, agentUsername: session.agentUsername },
      range,
      filters
    );
  } catch (e: unknown) {
    if (e instanceof Error && e.name === "SB24SessionExpiredError") {
      await prisma.sB24AgentSession.update({
        where: { id: session.id },
        data: { status: "EXPIRED", revokedAt: new Date(), revokedReason: "EXPIRED", providerState: null },
      });
      if (cfg) {
        await logConnection({
          configId: cfg.id,
          team: session.team,
          adminId: actorInfo?.adminId,
          adminName: actorInfo?.adminName,
          action: "REPORT",
          status: "SESSION_EXPIRED",
          message: "Provider BFF session ended — agent must re-authenticate",
        });
      }
      throw new AgentSessionError("External SB24 session expired — please sign in again", "EXPIRED");
    }
    const message = e instanceof Error ? e.message : "Cash history retrieval failed";
    if (cfg) {
      await logConnection({
        configId: cfg.id,
        team: session.team,
        adminId: actorInfo?.adminId,
        adminName: actorInfo?.adminName,
        action: "REPORT",
        status: "FAIL",
        message: message.slice(0, 300),
      });
    }
    throw new AgentSessionError(message, "AUTH_FAILED");
  }

  await prisma.sB24AgentSession.update({
    where: { id: session.id },
    data: { lastUsedAt: new Date() },
  });

  if (cfg) {
    await logConnection({
      configId: cfg.id,
      team: session.team,
      adminId: actorInfo?.adminId,
      adminName: actorInfo?.adminName,
      action: "REPORT",
      status: "OK",
      message: `Cash history ${range.start}${range.startTime ? " " + range.startTime : ""}${range.end !== range.start ? ` → ${range.end}` : ""}${range.endTime ? " " + range.endTime : ""}${report.complete ? "" : " (INCOMPLETE per provider)"} for ${session.agentUsername}`,
    });
  }

  return classifyCashHistory(report);
}

/**
 * Classify the cash-history result. The provider's own deposit/withdraw totals
 * are reconciled against row sums (D/W rows of the "amount" field); values are
 * never adjusted — a mismatch surfaces as DISCREPANCY.
 */
function classifyCashHistory(report: NormalizedCashHistory): CashHistoryResult {
  const fetchedAt = report.retrievedAt.toISOString();
  if (!report.complete) {
    return { state: "INCOMPLETE", report, fetchedAt };
  }
  if (report.rows.length === 0) {
    return { state: "EMPTY", report, fetchedAt };
  }

  // Two verified row shapes: by-time rows carry deposit/withdraw COLUMNS;
  // day-mode rows carry a single amount whose type (D/W) qualifies it.
  const byTimeColumns = report.rows.some((r) => "deposit" in r.values);
  const sumOf = (pick: (r: { values: Record<string, string | number | null> }) => number | null) =>
    report.rows.reduce((a, r) => a + (pick(r) ?? 0), 0);
  const depositSum = byTimeColumns
    ? sumOf((r) => (typeof r.values.deposit === "number" ? (r.values.deposit as number) : null))
    : sumOf((r) => (r.values.type === "DEPOSIT" && typeof r.values.amount === "number" ? (r.values.amount as number) : null));
  const withdrawSum = byTimeColumns
    ? sumOf((r) => (typeof r.values.withdraw === "number" ? (r.values.withdraw as number) : null))
    : sumOf((r) => (r.values.type === "WITHDRAWAL" && typeof r.values.amount === "number" ? (r.values.amount as number) : null));
  const mismatches: string[] = [];
  for (const [field, sum] of [["deposit", depositSum], ["withdraw", withdrawSum]] as const) {
    const providerTotal = report.totals[field];
    if (typeof providerTotal !== "number") continue;
    if (Math.abs(sum - providerTotal) > 0.011) {
      mismatches.push(`${field}: rows ${sum.toFixed(2)} vs provider total ${providerTotal.toFixed(2)}`);
    }
  }
  if (mismatches.length > 0) {
    return {
      state: "DISCREPANCY",
      report,
      discrepancy: `Totals do not match row sums (${mismatches.join("; ")}). Values are shown exactly as the provider sent them — re-fetch or report this to the partner if it persists.`,
      fetchedAt,
    };
  }
  return { state: "VALID", report, fetchedAt };
}
