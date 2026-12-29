// ============================================================================
// SB24 EXTERNAL INTEGRATION SEAM — the single place live provider calls live.
// ============================================================================
//
// Provider: agent.aamm24.me ("Sabong 24 — Partner & Agent Portal").
// VERIFIED 2026-12-27 against the provider's own frontend protocol + a live
// authorized account:
//
//   POST /bff/auth/login            { username, password } (JSON)
//       -> { authenticated, user, csrfToken } + BFF session cookie.
//          user: { id, accountId, username, role, type, status, parentId,
//                  parentName, parentRole, accountInfo }
//   GET  /bff/auth/session, POST /bff/auth/logout
//   GET  /bff/api/currency/getOwnCurrencies          -> { code, data: [{id,name}] }
//   GET  /bff/api/channel/getOwnChannels             -> { code, data: [...] }
//   GET  /bff/api/report/accountWinLoseDetail        (TODAY-only downline report)
//   GET  /bff/api/report/accountWinLoseDetailHistory (LATE report — past days,
//        same request shape; the portal picks HISTORY for any range that
//        includes days other than today)
//        ?draw=1&start=<offset>&length=<n>&start_date=YYYY-MM-DD&end_date=YYYY-MM-DD
//        &currencyId=<id>&channelId=<optional>&userId=<optional>
//        -> { draw, recordsTotal, recordsFiltered, data: [row], summary: {...} }
//        row: downUserId, username, role, accountInfo, betAmount, validAmount,
//             amountWin, currencyId, channelId, cross_commission, commission,
//             wl, comm, o_wl, o_comm, c_wl, c_comm, createdAt
//        summary: turnOver, validAmount, commission, winLose, wl, comm,
//                 o_wl, o_comm, c_wl, c_comm (whole queried range)
//
// Non-GET requests need header `X-CSRF-Token`; GETs do not. Dates are the
// provider's business day (Asia/Phnom_Penh, UTC+7). The provider enforces its
// own downline scoping server-side — we never bypass MFA/CAPTCHA or role
// restrictions, and no credentials, tokens or cookies ever reach the frontend.
// ============================================================================

import { SB24UrlError, safeFetch } from "@/lib/sb24/url-validation";
import { decryptSecret } from "@/lib/sb24/crypto";

/** Statuses surfaced on the API Configurations page (spec-part 13). */
export const CONNECTION_STATUS = {
  NOT_CONFIGURED: "NOT_CONFIGURED",
  TESTING: "TESTING",
  CONNECTED: "CONNECTED",
  AUTH_FAILED: "AUTH_FAILED",
  SESSION_EXPIRED: "SESSION_EXPIRED",
  SERVER_UNAVAILABLE: "SERVER_UNAVAILABLE",
  CONFIG_ERROR: "CONFIG_ERROR",
  DISABLED: "DISABLED",
} as const;
export type ConnectionStatus = (typeof CONNECTION_STATUS)[keyof typeof CONNECTION_STATUS];

/**
 * Kept for API-contract compatibility: routes previously mapped this during
 * the pre-verification phase. Live auth failures now raise
 * SB24AuthError / SB24SessionExpiredError instead.
 */
export class ExternalVerificationRequiredError extends Error {
  constructor(operation: string) {
    super(`External verification required: ${operation}`);
    this.name = "ExternalVerificationRequiredError";
  }
}

/** Rejected login: bad credentials, disabled account, or wrong account type. */
export class SB24AuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SB24AuthError";
  }
}

/** The provider BFF session ended — the local agent session must re-auth. */
export class SB24SessionExpiredError extends Error {
  constructor() {
    super("External SB24 session expired or was closed — please sign in again");
    this.name = "SB24SessionExpiredError";
  }
}

/** Minimal validated config shape used by probes/live calls. */
export interface Sb24ServerTarget {
  serverUrl: string; // e.g. https://agent.aamm24.me
  authEndpoint?: string | null;
  reportEndpoint?: string | null;
  timeoutMs: number;
}

export function toTarget(cfg: Sb24ServerTarget): Sb24ServerTarget {
  return cfg;
}

/** Approved partner host prefix. Configurable via env, defaulted to the one known partner. */
export function isApprovedPartnerHost(serverUrl: string): boolean {
  const allowed = (process.env.SB24_ALLOWED_HOSTS || "agent.aamm24.me")
    .split(",")
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);
  try {
    const host = new URL(serverUrl).hostname.toLowerCase();
    return allowed.some(
      (a) => host === a || host.endsWith("." + a) || a === "*" // "*": allow any https host (multi-partner setups)
    );
  } catch {
    return false;
  }
}

/**
 * REAL: probe the configured partner server — HTTPS validation, partner-domain
 * allowlist, public-DNS check, TLS handshake, response timing.
 */
export async function probeServer(target: Sb24ServerTarget): Promise<{
  reachable: boolean;
  status?: number;
  durationMs?: number;
  error?: string;
}> {
  try {
    if (!isApprovedPartnerHost(target.serverUrl)) {
      return { reachable: false, error: "Domain is not on the approved partner list" };
    }
    const { response: res, durationMs } = await safeFetch(target.serverUrl, {
      method: "GET",
      timeoutMs: target.timeoutMs,
      headers: { accept: "text/html,application/json;q=0.9,*/*;q=0.5" },
    } as RequestInit & { timeoutMs?: number });
    return { reachable: true, status: res.status, durationMs };
  } catch (e: unknown) {
    if (e instanceof SB24UrlError) {
      return { reachable: false, error: e.message };
    }
    return { reachable: false, error: "Server unreachable" };
  }
}

// ---------------------------------------------------------------------------
// Portal session helpers
// ---------------------------------------------------------------------------

export interface PortalUser {
  id: number;
  accountId: number;
  username: string;
  role: string;
  type: string;
  status: string;
  parentId: number | null;
  parentName: string | null;
  parentRole: string | null;
}

export interface PortalSessionState {
  kind: "portal";
  user: PortalUser;
  csrfToken: string;
  /** Cookie header to replay (name=token pairs only; attributes stripped). */
  cookieHeader: string;
}

function bffOrigin(serverUrl: string): string {
  return new URL(serverUrl).origin;
}

/** Collect name=value pairs from Set-Cookie headers for cookie replay. */
function collectCookies(res: Response, existing: string[]): string[] {
  const raw: string[] =
    typeof (res.headers as Headers & { getSetCookie?: () => string[] }).getSetCookie === "function"
      ? (res.headers as Headers & { getSetCookie?: () => string[] }).getSetCookie!()
      : (res.headers.get("set-cookie") ? [res.headers.get("set-cookie") as string] : []);
  for (const line of raw) {
    const pair = line.split(";")[0].trim();
    if (pair && pair.includes("=")) existing.push(pair);
  }
  return existing;
}

/** "HH:mm" or "HH:mm:ss" → "HH:mm:ss" (server-side boundary strings). */
function normalizeTime(t: string): string {
  const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(t.trim());
  if (!m) throw new SB24AuthError("Invalid time filter format");
  const hh = Math.min(23, Math.max(0, parseInt(m[1], 10)));
  const mm = Math.min(59, Math.max(0, parseInt(m[2], 10)));
  const ss = m[3] ? Math.min(59, Math.max(0, parseInt(m[3], 10))) : 0;
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}`;
}

async function portalRequest(
  url: string,
  init: { method: string; headers?: Record<string, string>; body?: string; timeoutMs: number }
): Promise<Response> {
  const { response } = await safeFetch(url, {
    method: init.method,
    timeoutMs: init.timeoutMs,
    headers: { accept: "application/json", ...(init.headers || {}) },
    body: init.body,
  } as RequestInit & { timeoutMs?: number });
  return response;
}

/** Login to the partner BFF and return the isolated session state (unencrypted). */
async function portalLogin(
  target: Sb24ServerTarget,
  username: string,
  password: string
): Promise<PortalSessionState> {
  if (!isApprovedPartnerHost(target.serverUrl)) {
    throw new SB24AuthError("Server is not on the approved partner domain list");
  }
  const res = await portalRequest(`${bffOrigin(target.serverUrl)}/bff/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username, password }),
    timeoutMs: target.timeoutMs,
  });

  let parsed: unknown;
  try {
    const text = await res.text();
    parsed = text.trim() ? JSON.parse(text) : null;
  } catch {
    throw new SB24AuthError("Unexpected response from the provider portal");
  }

  if (!res.ok) {
    const status = res.status;
    const code = (parsed as { code?: string; error?: string })?.code;
    const upstream = (parsed as { error?: string })?.error;
    if (status === 401) {
      throw new SB24AuthError("Invalid credentials for the external account");
    }
    throw new SB24AuthError(
      upstream || code || `External site returned HTTP ${status}`
    );
  }

  const body = parsed as {
    authenticated?: boolean;
    user?: PortalUser & { accountInfo?: unknown };
    csrfToken?: string;
    error?: string;
  } | null;

  if (!body || !body.authenticated || !body.user || !body.csrfToken) {
    throw new SB24AuthError("Authentication failed on the external portal");
  }

  if (body.user.status && body.user.status !== "ACTIVE") {
    throw new SB24AuthError("This external account is restricted or disabled");
  }
  if (body.user.role === "PLAYER" || body.user.role === "PLAYER_CASH") {
    throw new SB24AuthError("Player accounts cannot retrieve reports");
  }

  const cookies = collectCookies(res, []);
  return {
    kind: "portal",
    user: { ...body.user, accountInfo: undefined } as PortalUser,
    csrfToken: body.csrfToken,
    cookieHeader: cookies.join("; "),
  };
}

// ---------------------------------------------------------------------------
// Master authentication — real (BFF login via stored encrypted credentials)
// ---------------------------------------------------------------------------

export interface MasterAuthResult {
  /** Unencrypted provider session state blob (opaque; caller encrypts it). */
  providerState: string;
  expiresAt: Date;
}

export async function authenticateMaster(
  cfg: {
    serverUrl: string;
    authEndpoint?: string | null;
    authMethod: string;
    timeoutMs: number;
    masterUsername: string | null;
    masterPasswordEnc: string | null;
  },
  opts: { skipPasswordDecrypt?: boolean } = {}
): Promise<MasterAuthResult> {
  if (!cfg.masterUsername || !cfg.masterPasswordEnc) {
    throw new SB24AuthError("No master credentials stored for this team");
  }
  if (opts.skipPasswordDecrypt) {
    throw new SB24AuthError("Master credentials are not readable");
  }
  const password = decryptSecret(cfg.masterPasswordEnc);
  const state = await portalLogin(toTarget(cfg), cfg.masterUsername, password);

  // BFF session lifetime is opaque to us; our own agent-session TTL (8h)
  // always bounds this, so keep a conservative 24h cap here.
  return {
    providerState: JSON.stringify(state),
    expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
  };
}

// ---------------------------------------------------------------------------
// Agent authentication — real (BFF login; agent password never persisted)
// ---------------------------------------------------------------------------

export async function authenticateAgent(
  cfg: {
    serverUrl: string;
    authEndpoint?: string | null;
    timeoutMs: number;
  },
  input: { masterState: string | null; agentUsername: string; agentPassword: string }
): Promise<MasterAuthResult> {
  const state = await portalLogin(toTarget(cfg), input.agentUsername, input.agentPassword);

  // Relationship verification: when a master session exists and the external
  // account is not the master itself, the agent must sit in the master's
  // downline (parentId = master accountId, or the same account). This is a
  // local safety check — the provider ALSO scopes all reports server-side.
  if (input.masterState) {
    try {
      const master = JSON.parse(input.masterState) as PortalSessionState;
      if (
        master.kind === "portal" &&
        state.user.username !== master.user.username
      ) {
        const inDownline =
          state.user.parentId === master.user.accountId ||
          state.user.parentId === master.user.id ||
          state.user.accountId === master.user.accountId;
        if (!inDownline) {
          throw new SB24AuthError(
            "This external agent does not belong to this team's master account"
          );
        }
      }
      // Missing/unparseable master state → skip the check; the provider still
      // scopes every report to the logged-in account's own downline.
    } catch (e) {
      if (e instanceof SB24AuthError) throw e;
    }
  }

  return {
    providerState: JSON.stringify(state),
    expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
  };
}

// ---------------------------------------------------------------------------
// Daily report retrieval — real (paginated /bff report + provider summary)
// ---------------------------------------------------------------------------

/**
 * Normalized daily report: raw provider fields carried by documented name
 * (no invented names, no altered values), provider-report summary totals,
 * and an explicit completeness flag derived from pagination.
 */
export interface NormalizedDailyReport {
  team: string;
  agentUsername: string;
  reportDate: string; // provider business-day date (ISO yyyy-mm-dd)
  currency: string | null;
  rows: {
    id?: string;
    values: Record<string, string | number | null>;
  }[];
  totals: Record<string, number | null>;
  complete: boolean;
  retrievedAt: Date;
}

const REPORT_PAGE_SIZE = 100;
const MAX_REPORT_PAGES = 200; // 20,000 rows cap; beyond that flagged INCOMPLETE

// ---------------------------------------------------------------------------
// Cash History — real (paginated /bff transaction list + deposit/withdraw totals)
// ---------------------------------------------------------------------------

export interface CashHistoryFilters {
  currencyId?: number;
  /** D = deposit, W = withdrawal (provider's transType codes). */
  transType?: "D" | "W";
  /** Username search, provider search_field. */
  searchField?: string;
}

/**
 * Range for cash history. Date-only (start==end typically) uses the verified
 * /getChildTransactions endpoint. When startTime or endTime is given, the
 * verified /getChildTransactionsByTime endpoint is used with
 * "YYYY-MM-DD HH:mm:ss" boundaries — supports overnight working hours by
 * picking an "end" on a later calendar day.
 */
export interface CashHistoryRange {
  start: string;
  end: string;
  startTime?: string;
  endTime?: string;
}

export interface NormalizedCashHistory {
  start: string;
  end: string;
  currency: string | null;
  rows: { id?: string; values: Record<string, string | number | null> }[];
  totals: Record<string, number | null>;
  complete: boolean;
  retrievedAt: Date;
}

/**
 * Paginated cash-transaction list for a date range (verified portal schema):
 * rows carry account/currency/amount/oldBalance/newBalance/transType/
 * creator; totals are the provider's summary {deposit, withdraw}. Nested
 * provider objects are flattened to explicit normalized field names — no
 * invented numbers, only selected provider values.
 */
export async function fetchCashHistory(
  cfg: { serverUrl: string; timeoutMs: number },
  session: { providerState: string | null; agentUsername: string },
  range: CashHistoryRange,
  filters: CashHistoryFilters = {}
): Promise<NormalizedCashHistory> {
  if (!session.providerState) {
    throw new SB24SessionExpiredError();
  }
  let state: PortalSessionState;
  try {
    state = JSON.parse(session.providerState) as PortalSessionState;
  } catch {
    throw new SB24SessionExpiredError();
  }
  if (state.kind !== "portal" || !state.cookieHeader) {
    throw new SB24SessionExpiredError();
  }

  const byTime = !!(range.startTime || range.endTime);
  const endpoint = byTime
    ? "/bff/api/transaction/getChildTransactionsByTime"
    : "/bff/api/transaction/getChildTransactions";
  // Day mode: provider takes YYYY-MM-DD. By-time mode: verified
  // "YYYY-MM-DD HH:mm:ss" strings (portal builds them the same way).
  const startDate = byTime ? `${range.start} ${normalizeTime(range.startTime ?? "00:00")}` : range.start;
  const endDate = byTime ? `${range.end} ${normalizeTime(range.endTime ?? "23:59")}` : range.end;

  const origin = bffOrigin(cfg.serverUrl);
  const headers = { cookie: state.cookieHeader };

  let currencyName: string | null = null;
  let currencyId = filters.currencyId;
  if (currencyId === undefined) {
    try {
      const curRes = await portalRequest(`${origin}/bff/api/currency/getOwnCurrencies`, {
        method: "GET",
        headers,
        timeoutMs: cfg.timeoutMs,
      });
      const cur = (await curRes.json()) as { data?: { id: number; name: string }[] } | null;
      if (Array.isArray(cur?.data) && cur.data.length > 0) {
        currencyName = cur.data[0].name || null;
        currencyId = cur.data[0].id;
      }
    } catch {
      // catalog unavailable: omit the filter, never fabricate a default
    }
  }

  const rows: { id?: string; values: Record<string, string | number | null> }[] = [];
  let totals: Record<string, number | null> = {};
  let start = 0;
  let recordsTotal = 0;
  let recordsFiltered = 0;
  let complete = false;

  for (let page = 0; page < MAX_REPORT_PAGES; page++) {
    const q = new URLSearchParams({
      draw: "1",
      start: String(start),
      length: String(REPORT_PAGE_SIZE),
      start_date: startDate,
      end_date: endDate,
    });
    if (currencyId !== undefined) q.set("currencyId", String(currencyId));
    if (filters.transType) q.set("trans_type", filters.transType);
    if (filters.searchField && filters.searchField.trim()) {
      q.set("search_field", filters.searchField.trim());
    }

    const res = await portalRequest(
      `${origin}${endpoint}?${q.toString()}`,
      { method: "GET", headers, timeoutMs: cfg.timeoutMs }
    );

    if (res.status === 401) {
      throw new SB24SessionExpiredError();
    }
    if (!res.ok) {
      let upstream = "";
      try {
        const err = await res.text();
        upstream = (JSON.parse(err) as { error?: string })?.error || "";
      } catch { /* keep empty */ }
      throw new SB24AuthError(upstream || `Provider returned HTTP ${res.status}`);
    }

    const body = (await res.json()) as {
      recordsTotal?: number;
      recordsFiltered?: number;
      data?: CashTransactionRowRaw[];
      summary?: { deposit?: number | null; withdraw?: number | null };
    } | null;
    if (!body || !Array.isArray(body.data)) {
      throw new SB24AuthError("Unexpected provider cash-history response structure");
    }

    for (const raw of body.data) {
      if (!raw || typeof raw !== "object") continue;
      const acct = typeof raw.account === "object" && raw.account !== null ? raw.account : null;
      const user = acct?.user && typeof acct.user === "object" ? acct.user : null;
      const currency = typeof raw.currency === "object" && raw.currency !== null ? raw.currency : null;
      const creator = typeof raw.creator === "object" && raw.creator !== null ? raw.creator : null;
  const byTimeRaw = raw as CashTransactionRowRaw & { deposit?: number | null; withdraw?: number | null };
      rows.push({
        id: raw.id != null ? String(raw.id) : undefined,
        values: {
          created_at: raw.createdAt ?? null,
          account: user?.username ?? acct?.username ?? null,
          currency: currency?.name ?? null,
          ...(byTime
            ? {
                deposit: typeof byTimeRaw.deposit === "number" ? byTimeRaw.deposit : null,
                withdraw: typeof byTimeRaw.withdraw === "number" ? byTimeRaw.withdraw : null,
              }
            : {
                amount: typeof raw.amount === "number" ? raw.amount : null,
              }),
          old_balance: typeof raw.oldBalance === "number" ? raw.oldBalance : null,
          new_balance: typeof raw.newBalance === "number" ? raw.newBalance : null,
          type: raw.transType === "D" ? "DEPOSIT" : raw.transType === "W" ? "WITHDRAWAL" : raw.transType ?? null,
          created_by: creator?.username ?? null,
        },
      });
    }
    if (body.summary && typeof body.summary === "object") {
      totals = {
        ...totals,
        deposit: body.summary.deposit ?? null,
        withdraw: body.summary.withdraw ?? null,
      };
    }
    recordsTotal = Number(body.recordsTotal ?? recordsTotal);
    recordsFiltered = Number(body.recordsFiltered ?? recordsFiltered);

    start += body.data.length;
    const expected = Math.max(recordsTotal, recordsFiltered);
    if (body.data.length < REPORT_PAGE_SIZE || start >= expected) {
      complete = true;
      break;
    }
  }

  return {
    start: range.start,
    end: range.end,
    currency: currencyName,
    rows,
    totals,
    complete,
    retrievedAt: new Date(),
  };
}

/**
 * Balance book (verified live 2026-12-28): /bff/api/balance_history/list rows
 * are { id, credit, debit, old_balance, new_balance, module, remark, createdAt }
 * — snake_case. Fetched per own currency (currencyId param) so USD and KHR
 * books stay separate; rows sorted chronologically (newest-first → reversed).
 */
export async function fetchBalanceBook(
  cfg: { serverUrl: string; timeoutMs: number },
  session: { providerState: string | null },
  range: CashHistoryRange
): Promise<{
  perCurrency: { currency: string; exchangeRate: number | null; opening: number | null; closing: number | null; rowCount: number; complete: boolean }[];
  current: { currency: string; amount: number | null; exchangeRate: number | null; accountId: number | null }[];
}> {
  if (!session.providerState) throw new SB24SessionExpiredError();
  let state: PortalSessionState;
  try {
    state = JSON.parse(session.providerState) as PortalSessionState;
  } catch {
    throw new SB24SessionExpiredError();
  }
  if (state.kind !== "portal" || !state.cookieHeader) throw new SB24SessionExpiredError();

  const origin = bffOrigin(cfg.serverUrl);
  const headers = { cookie: state.cookieHeader };
  const numOr = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

  const current: { currency: string; amount: number | null; exchangeRate: number | null; accountId: number | null }[] = [];
  let accountId: number | null = null;
  const currencies: { id: number; name: string; exchangeRate: number | null }[] = [];
  try {
    const b = (await (await portalRequest(`${origin}/bff/api/currency/getOwnBalances`, { method: "GET", headers, timeoutMs: cfg.timeoutMs })).json()) as {
      data?: { id: number; name: string; exchangeRate?: number; account_balances?: { amount?: number; accountId?: number } | null }[];
    } | null;
    for (const row of b?.data ?? []) {
      const ab = row.account_balances ?? null;
      if (accountId === null && ab && typeof ab.accountId === "number") accountId = ab.accountId;
      currencies.push({ id: row.id, name: row.name, exchangeRate: numOr(row.exchangeRate) });
      current.push({
        currency: row.name,
        amount: ab ? numOr(ab.amount) : null,
        exchangeRate: numOr(row.exchangeRate),
        accountId: ab && typeof ab.accountId === "number" ? ab.accountId : null,
      });
    }
  } catch {
    // current balances unavailable → per-currency books stay empty
  }

  const perCurrency: { currency: string; exchangeRate: number | null; opening: number | null; closing: number | null; rowCount: number; complete: boolean }[] = [];
  if (accountId !== null) {
    const startDate = range.startTime ? `${range.start} ${normalizeTime(range.startTime)}` : range.start;
    const endDate = range.endTime ? `${range.end} ${normalizeTime(range.endTime)}` : range.end;
    for (const cur of currencies) {
      let opening: number | null = null;
      let closing: number | null = null;
      let rowCount = 0;
      let complete = true;
      try {
        let start = 0;
        let expected = Infinity;
        let oldest: number | null = null; // old_balance of the first movement
        let newest: number | null = null; // new_balance of the last movement
        let minCreated = "", maxCreated = "";
        for (let page = 0; page < MAX_REPORT_PAGES; page++) {
          const q = new URLSearchParams({
            draw: "1", start: String(start), length: String(REPORT_PAGE_SIZE),
            accountId: String(accountId), currencyId: String(cur.id),
            start_date: startDate, end_date: endDate,
          });
          const res = await portalRequest(`${origin}/bff/api/balance_history/list?${q.toString()}`, { method: "GET", headers, timeoutMs: cfg.timeoutMs });
          if (!res.ok) { complete = false; break; }
          const body = (await res.json()) as {
            recordsTotal?: number; recordsFiltered?: number;
            data?: { old_balance?: number; new_balance?: number; createdAt?: string; oldBalance?: number; newBalance?: number }[];
          } | null;
          const rows = (body?.data ?? []).filter((r) => r && typeof r === "object");
          rowCount += rows.length;
          expected = Math.max(numOr(body?.recordsTotal) ?? 0, numOr(body?.recordsFiltered) ?? 0);
          for (const r of rows) {
            const oldB = numOr(r.old_balance ?? r.oldBalance);
            const newB = numOr(r.new_balance ?? r.newBalance);
            const created = typeof r.createdAt === "string" ? r.createdAt : "";
            if (created && (!minCreated || created < minCreated || (created === minCreated && (opening == null)))) minCreated = created;
            if (created && (!maxCreated || created > maxCreated)) maxCreated = created;
            // track chronological extremes by created timestamp
            if (oldB != null && (minCreated === created || oldest == null)) {
              if (oldest == null || created <= minCreated) { oldest = oldB; minCreated = created; }
            }
            if (newB != null && created >= maxCreated) { newest = newB; maxCreated = created; }
          }
          start += rows.length;
          if (rows.length < REPORT_PAGE_SIZE || start >= expected) { complete = true; break; }
        }
        opening = oldest;
        closing = newest;
      } catch {
        opening = null; closing = null; complete = false;
      }
      perCurrency.push({
        currency: cur.name, exchangeRate: cur.exchangeRate,
        opening, closing, rowCount, complete,
      });
    }
  }

  return { perCurrency, current };
}

interface CashTransactionRowRaw {
  id?: number;
  createdAt?: string;
  account?: { username?: string; user?: { username?: string } | null } | number | null;
  currency?: { name?: string } | number | null;
  amount?: number | null;
  oldBalance?: number | null;
  newBalance?: number | null;
  transType?: string | null;
  creator?: { username?: string } | null;
  deposit?: number | null;
  withdraw?: number | null;
  [key: string]: unknown;
}

function mapTxRow(raw: CashTransactionRowRaw, byTime: boolean): { id?: string; values: Record<string, string | number | null> } {
  const acct = typeof raw.account === "object" && raw.account !== null ? raw.account : null;
  const user = acct?.user && typeof acct.user === "object" ? acct.user : null;
  const currency = typeof raw.currency === "object" && raw.currency !== null ? raw.currency : null;
  const creator = typeof raw.creator === "object" && raw.creator !== null ? raw.creator : null;
  const values: Record<string, string | number | null> = {
    created_at: raw.createdAt ?? null,
    account: user?.username ?? acct?.username ?? null,
    currency: currency?.name ?? null,
    ...(byTime
      ? {
          deposit: typeof raw.deposit === "number" ? raw.deposit : null,
          withdraw: typeof raw.withdraw === "number" ? raw.withdraw : null,
        }
      : {
          amount: typeof raw.amount === "number" ? raw.amount : null,
        }),
    old_balance: typeof raw.oldBalance === "number" ? raw.oldBalance : null,
    new_balance: typeof raw.newBalance === "number" ? raw.newBalance : null,
    type: raw.transType === "D" ? "DEPOSIT" : raw.transType === "W" ? "WITHDRAWAL" : raw.transType ?? null,
    created_by: creator?.username ?? null,
  };
  // pass through channel-like fields when the provider sends them (Game Type)
  for (const [k, v] of Object.entries(raw)) {
    if (/channel/i.test(k) && (typeof v === "string" || typeof v === "number" || v === null)) {
      values[k] = v;
    }
  }
  return { id: raw.id != null ? String(raw.id) : undefined, values };
}

/**
 * Raw source for the daily ledger: own currency catalog (with the provider's
 * explicit exchange rates) + every mapped transaction row for the range.
 */
export async function fetchLedgerSource(
  cfg: { serverUrl: string; timeoutMs: number },
  session: { providerState: string | null; agentUsername: string },
  range: CashHistoryRange,
  filters: CashHistoryFilters = {}
): Promise<{
  currencies: { id: number; name: string; exchangeRate: number | null; htmlSign: string | null }[];
  rows: { id?: string; values: Record<string, string | number | null> }[];
  providerTotals: { deposit: number | null; withdraw: number | null } | null;
  complete: boolean;
}> {
  if (!session.providerState) throw new SB24SessionExpiredError();
  let state: PortalSessionState;
  try {
    state = JSON.parse(session.providerState) as PortalSessionState;
  } catch {
    throw new SB24SessionExpiredError();
  }
  if (state.kind !== "portal" || !state.cookieHeader) throw new SB24SessionExpiredError();

  const origin = bffOrigin(cfg.serverUrl);
  const headers = { cookie: state.cookieHeader };

  const currencies: { id: number; name: string; exchangeRate: number | null; htmlSign: string | null }[] = [];
  try {
    const c = (await (await portalRequest(`${origin}/bff/api/currency/getOwnCurrencies`, { method: "GET", headers, timeoutMs: cfg.timeoutMs })).json()) as { data?: { id: number; name: string }[] } | null;
    const b = (await (await portalRequest(`${origin}/bff/api/currency/getOwnBalances`, { method: "GET", headers, timeoutMs: cfg.timeoutMs })).json()) as { data?: { id: number; name: string; exchangeRate?: number; htmlSign?: string }[] } | null;
    const balMap = new Map((b?.data ?? []).map((x) => [x.id, x]));
    for (const c0 of c?.data ?? []) {
      currencies.push({
        id: c0.id,
        name: c0.name,
        exchangeRate: balMap.get(c0.id)?.exchangeRate ?? null,
        htmlSign: balMap.get(c0.id)?.htmlSign ?? null,
      });
    }
  } catch {
    // catalogs unavailable: ledger proceeds currency-blind (rows carry names)
  }

  const byTime = !!(range.startTime || range.endTime);
  const endpoint = byTime
    ? "/bff/api/transaction/getChildTransactionsByTime"
    : "/bff/api/transaction/getChildTransactions";
  const startDate = byTime ? `${range.start} ${normalizeTime(range.startTime ?? "00:00")}` : range.start;
  const endDate = byTime ? `${range.end} ${normalizeTime(range.endTime ?? "23:59")}` : range.end;

  const rows: { id?: string; values: Record<string, string | number | null> }[] = [];
  let totals: { deposit: number | null; withdraw: number | null } | null = null;
  let start = 0;
  let recordsTotal = 0;
  let recordsFiltered = 0;
  let complete = false;

  for (let page = 0; page < MAX_REPORT_PAGES; page++) {
    const q = new URLSearchParams({
      draw: "1", start: String(start), length: String(REPORT_PAGE_SIZE),
      start_date: startDate, end_date: endDate,
    });
    if (currencies.length > 0) q.set("currencyId", String(currencies[0].id));
    if (filters.transType) q.set("trans_type", filters.transType);
    if (filters.searchField && filters.searchField.trim()) q.set("search_field", filters.searchField.trim());

    const res = await portalRequest(`${origin}${endpoint}?${q.toString()}`, { method: "GET", headers, timeoutMs: cfg.timeoutMs });
    if (res.status === 401) throw new SB24SessionExpiredError();
    if (!res.ok) {
      let upstream = "";
      try { upstream = (JSON.parse(await res.text()) as { error?: string })?.error || ""; } catch { /* keep */ }
      throw new SB24AuthError(upstream || `Provider returned HTTP ${res.status}`);
    }
    const body = (await res.json()) as {
      recordsTotal?: number; recordsFiltered?: number;
      data?: CashTransactionRowRaw[];
      summary?: { deposit?: number | null; withdraw?: number | null };
    } | null;
    if (!body || !Array.isArray(body.data)) {
      throw new SB24AuthError("Unexpected provider report response structure");
    }
    for (const raw of body.data) {
      if (raw && typeof raw === "object") rows.push(mapTxRow(raw, byTime));
    }
    if (body.summary && typeof body.summary === "object" && !totals) {
      totals = { deposit: body.summary.deposit ?? null, withdraw: body.summary.withdraw ?? null };
    }
    recordsTotal = Number(body.recordsTotal ?? recordsTotal);
    recordsFiltered = Number(body.recordsFiltered ?? recordsFiltered);
    start += body.data.length;
    const expected = Math.max(recordsTotal, recordsFiltered);
    if (body.data.length < REPORT_PAGE_SIZE || start >= expected) {
      complete = true;
      break;
    }
  }

  return { currencies, rows, providerTotals: totals, complete };
}

/**
 * Provider-side account names (portal "Account Info") for the logged-in
 * agent's own downline. VERIFIED from the provider's own frontend:
 * /api/accounts/getDownLineByUserId (DataTables paging, userId filter) rows
 * carry { user: { username, role, status }, accountInfo, accountVipId, ... }
 * — agents edit accountInfo per downline account (updateInfo). Cash
 * transaction rows carry NO name field, which is exactly why the portal shows
 * names from the account lists. Returns username → accountInfo (empty when
 * unavailable or unset — never invented).
 */
export async function fetchDownlineNames(
  cfg: { serverUrl: string; timeoutMs: number },
  session: { providerState: string | null; agentUsername: string }
): Promise<Map<string, string>> {
  if (!session.providerState) throw new SB24SessionExpiredError();
  let state: PortalSessionState;
  try {
    state = JSON.parse(session.providerState) as PortalSessionState;
  } catch {
    throw new SB24SessionExpiredError();
  }
  if (state.kind !== "portal" || !state.cookieHeader) throw new SB24SessionExpiredError();

  const origin = bffOrigin(cfg.serverUrl);
  const headers = { cookie: state.cookieHeader };
  const out = new Map<string, string>();

  // The provider downlines by the numeric account id; the session carries both
  // `id` and `accountId` — try the primary user id first, fall back once.
  for (const key of ["id", "accountId"] as const) {
    const userId = state.user?.[key];
    if (typeof userId !== "number") continue;
    let start = 0;
    for (let page = 0; page < MAX_REPORT_PAGES; page++) {
      const q = new URLSearchParams({
        draw: String(page + 1),
        start: String(start),
        length: String(REPORT_PAGE_SIZE),
        userId: String(userId),
      });
      const res = await portalRequest(
        `${origin}/bff/api/accounts/getDownLineByUserId?${q.toString()}`,
        { method: "GET", headers, timeoutMs: cfg.timeoutMs }
      );
      if (res.status === 401) throw new SB24SessionExpiredError();
      if (!res.ok) break;
      const body = (await res.json()) as {
        recordsTotal?: number;
        recordsFiltered?: number;
        data?: unknown[];
      } | null;
      const rows = Array.isArray(body?.data) ? (body!.data as unknown[]) : [];
      for (const raw of rows) {
        if (!raw || typeof raw !== "object") continue;
        const r = raw as Record<string, unknown>;
        const user = r.user && typeof r.user === "object" ? (r.user as Record<string, unknown>) : r;
        const username = typeof user.username === "string" ? user.username : null;
        const info = typeof r.accountInfo === "string" ? r.accountInfo.trim() : "";
        if (username && info) out.set(username, info);
      }
      start += rows.length;
      const expected = Number(body?.recordsFiltered ?? body?.recordsTotal ?? 0);
      if (rows.length < REPORT_PAGE_SIZE || start >= expected) break;
    }
    if (out.size > 0) break; // this userId resolved the downline
  }
  return out;
}

export async function fetchAccountDetailReport(
  cfg: { serverUrl: string; reportEndpoint?: string | null; timeoutMs: number },
  session: { providerState: string | null; agentUsername: string },
  rangeStart: string,
  rangeEnd: string
): Promise<NormalizedDailyReport> {
  if (!session.providerState) {
    throw new SB24SessionExpiredError();
  }
  let state: PortalSessionState;
  try {
    state = JSON.parse(session.providerState) as PortalSessionState;
  } catch {
    throw new SB24SessionExpiredError();
  }
  if (state.kind !== "portal" || !state.cookieHeader) {
    throw new SB24SessionExpiredError();
  }

  const origin = bffOrigin(cfg.serverUrl);
  const headers = { cookie: state.cookieHeader };

  // Currency catalogs (own scopes) — first currency is the account default.
  // The provider portal ALWAYS has own currencies for an authenticated
  // agent; an empty/unavailable catalog against a fresh cookie means the BFF
  // session was not fully initialized. Querying accountWinLoseDetail without
  // the provider's currencyId filter then returns EMPTY rows silently — so
  // retry the catalog once, and if it still fails, surface the problem
  // instead of showing a misleading "no accounts" report.
  let currencyName: string | null = null;
  let currencyId: number | undefined;
  for (let attempt = 0; attempt < 2 && currencyId === undefined; attempt++) {
    if (attempt > 0) await new Promise((r) => setTimeout(r, 400));
    let res: Response;
    try {
      res = await portalRequest(`${origin}/bff/api/currency/getOwnCurrencies`, {
        method: "GET",
        headers,
        timeoutMs: cfg.timeoutMs,
      });
    } catch {
      continue; // retried below; surface if unresolved
    }
    if (res.status === 401) {
      // A dead BFF session 401s on the catalog too — say THE reason.
      throw new SB24SessionExpiredError();
    }
    const cur = (await res.json().catch(() => null)) as { data?: { id: number; name: string }[] } | null;
    const list = cur?.data;
    if (Array.isArray(list) && list.length > 0) {
      currencyName = list[0].name || null;
      currencyId = list[0].id;
    }
  }
  if (currencyId === undefined) {
    throw new SB24AuthError(
      "Provider currency catalog unavailable (session not initialized) — sign out and sign in again, then re-run the report"
    );
  }
  // Endpoint by report mode (provider portal protocol, read from the
  // portal's own frontend): the regular accountWinLoseDetail covers ONLY the
  // provider's business day today; past ranges use the Late report
  // accountWinLoseDetailHistory (same request shape, separate endpoint).
  const providerToday = new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const useHistory = !(rangeStart === providerToday && rangeEnd === providerToday);
  const endpoint = useHistory
    ? "/bff/api/report/accountWinLoseDetailHistory"
    : "/bff/api/report/accountWinLoseDetail";
  const rows: { id?: string; values: Record<string, string | number | null> }[] = [];
  let totals: Record<string, number | null> = {};
  let start = 0;
  let recordsTotal = 0;
  let recordsFiltered = 0;
  let complete = false;

  for (let page = 0; page < MAX_REPORT_PAGES; page++) {
    const q = new URLSearchParams({
      draw: "1",
      start: String(start),
      length: String(REPORT_PAGE_SIZE),
      start_date: rangeStart,
      end_date: rangeEnd,
    });
    if (currencyId !== undefined) q.set("currencyId", String(currencyId));

    const res = await portalRequest(
      `${origin}${endpoint}?${q.toString()}`,
      { method: "GET", headers, timeoutMs: cfg.timeoutMs }
    );

    if (res.status === 401) {
      throw new SB24SessionExpiredError();
    }
    if (!res.ok) {
      let upstream = "";
      try {
        const err = await res.text();
        upstream = (JSON.parse(err) as { error?: string })?.error || "";
      } catch { /* keep empty */ }
      throw new SB24AuthError(upstream || `Provider returned HTTP ${res.status}`);
    }

    const body = (await res.json()) as {
      recordsTotal?: number;
      recordsFiltered?: number;
      data?: unknown[];
      summary?: Record<string, number | null>;
    } | null;
    if (!body || !Array.isArray(body.data)) {
      throw new SB24AuthError("Unexpected provider report response structure");
    }

    for (const raw of body.data) {
      if (raw && typeof raw === "object") {
        const rec = raw as { downUserId?: number } & Record<string, unknown>;
        const values: Record<string, string | number | null> = {};
        for (const [k, v] of Object.entries(rec)) {
          if (typeof v === "string" || typeof v === "number") values[k] = v;
          else if (typeof v === "boolean") values[k] = String(v);
          else if (v === null) values[k] = null;
        }
        rows.push({ id: rec.downUserId != null ? String(rec.downUserId) : undefined, values });
      }
    }
    if (body.summary && typeof body.summary === "object") {
      totals = { ...totals, ...body.summary };
    }
    recordsTotal = Number(body.recordsTotal ?? recordsTotal);
    recordsFiltered = Number(body.recordsFiltered ?? recordsFiltered);

    start += body.data.length;
    const expected = Math.max(recordsTotal, recordsFiltered);
    if (body.data.length < REPORT_PAGE_SIZE || start >= expected) {
      complete = true;
      break;
    }
  }

  // TEMP DIAGNOSTIC (2026-12-29): field sums vs the provider's own summary,
  // to reconcile 185-vs-172 rows and the total win/lose mismatch.
  const sumOf = (f: string) => rows.reduce((a, r) => a + (typeof r.values[f] === "number" ? (r.values[f] as number) : 0), 0);
  console.error(
    `[SB24 CB DIAG] range=${rangeStart}→${rangeEnd} endpoint=${useHistory ? "History" : "Today"} ` +
    `currency=${currencyId}:${currencyName} complete=${complete} rows=${rows.length} ` +
    `sum(amountWin)=${sumOf("amountWin").toFixed(2)} sum(winLose)=${sumOf("winLose").toFixed(2)} ` +
    `sum(wl)=${sumOf("wl").toFixed(2)} sum(o_wl)=${sumOf("o_wl").toFixed(2)} sum(c_wl)=${sumOf("c_wl").toFixed(2)} ` +
    `sum(wl+comm)=${rows.reduce((a, r) => a + (typeof r.values.wl === "number" ? r.values.wl as number : 0) + (typeof r.values.comm === "number" ? r.values.comm as number : 0), 0).toFixed(2)} ` +
    `summary=${JSON.stringify(totals)}`
  );

  // TEMP DIAGNOSTIC (2026-12-29): reconcile vs the SB24 portal — day slices
  // and userId variants, all through this same (working) request context.
  for (const d of ["21", "22", "23", "24", "25", "26", "27", "28"]) {
    const q = new URLSearchParams({ draw: "1", start: "0", length: "500", start_date: `2026-12-${d}`, end_date: `2026-12-${d}`, currencyId: String(currencyId) });
    try {
      const r = await portalRequest(`${origin}/bff/api/report/accountWinLoseDetailHistory?${q}`, { method: "GET", headers, timeoutMs: cfg.timeoutMs });
      const b = await r.json().catch(() => null) as any;
      console.error(`[SB24 CB DIAG day] 12-${d}: http=${r.status} rows=${b?.recordsTotal} winLose=${b?.summary?.winLose}`);
    } catch (e) {
      console.error(`[SB24 CB DIAG day] 12-${d}: failed ${(e as Error).message.slice(0, 80)}`);
    }
  }
  try {
    const sessObj = (() => { try { return JSON.parse(session.providerState!) as any; } catch { return undefined; } })();
    const userId = sessObj?.user?.id;
    const variants: [string, Record<string, string>][] = [
      ["no currencyId", {}],
      ["currencyId=1", { currencyId: "1" }],
      ["currencyId=2", { currencyId: "2" }],
      ["currencyId=4", { currencyId: "4" }],
      ["currencyId=1 + userId", { currencyId: "1", userId: String(userId) }],
      ["no currencyId + userId", { userId: String(userId) }],
      ["21→27 KHR len=100", { length: "100" }],
    ];
    const q = new URLSearchParams({ draw: "1", start: "0", length: "500", start_date: rangeStart, end_date: rangeEnd });
    for (const [label, extra] of variants) {
      for (const [k, v] of Object.entries(extra)) if (v !== "undefined") q.set(k, v);
      const r = await portalRequest(`${origin}/bff/api/report/accountWinLoseDetailHistory?${q}`, { method: "GET", headers, timeoutMs: cfg.timeoutMs });
      const b = await r.json().catch(() => null) as any;
      console.error(`[SB24 CB DIAG variant] ${label}: http=${r.status} rows=${b?.recordsTotal} winLose=${b?.summary?.winLose} valid=${b?.summary?.validAmount}`);
    }
    // channel dimension: the portal's report page loads its own channel catalog.
    for (const cat of ["/bff/api/channel/getAccountChannels", "/bff/api/channel/getOwnChannels"]) {
      try {
        const r = await portalRequest(`${origin}${cat}`, { method: "GET", headers, timeoutMs: cfg.timeoutMs });
        const b = await r.json().catch(() => null) as any;
        console.error(`[SB24 CB DIAG channels] ${cat}: http=${r.status} ${JSON.stringify(b?.data ?? b).slice(0, 400)}`);
        for (const ch of (b?.data ?? []) as any[]) {
          const q = new URLSearchParams({ draw: "1", start: "0", length: "500", start_date: rangeStart, end_date: rangeEnd, currencyId: String(currencyId), channelId: String(ch.id) });
          const rr = await portalRequest(`${origin}/bff/api/report/accountWinLoseDetailHistory?${q}`, { method: "GET", headers, timeoutMs: cfg.timeoutMs });
          const rb = await rr.json().catch(() => null) as any;
          console.error(`[SB24 CB DIAG channel] channelId=${ch.id} (${ch.name ?? "?"}): http=${rr.status} rows=${rb?.recordsTotal} winLose=${rb?.summary?.winLose}`);
        }
      } catch (e) {
        console.error(`[SB24 CB DIAG channels] ${cat} failed: ${(e as Error).message.slice(0, 80)}`);
      }
    }
  } catch (e) {
    console.error(`[SB24 CB DIAG variant] failed: ${(e as Error).message.slice(0, 100)}`);
  }
  // TEMP DIAGNOSTIC: cash-history (transaction) totals for the same range —
  // the portal's other weekly numbers live there, not in the account rows.
  for (const [label, mode] of [["cash day-mode", "day"], ["cash by-time 00:00-23:59", "time"]] as [string, string][]) {
    try {
      const q = new URLSearchParams({ draw: "1", start: "0", length: "500", start_date: rangeStart, end_date: rangeEnd, currencyId: String(currencyId) });
      const path = mode === "time" ? "/bff/api/transaction/getChildTransactionsByTime" : "/bff/api/transaction/getChildTransactions";
      const r = await portalRequest(`${origin}${path}?${q}`, { method: "GET", headers, timeoutMs: cfg.timeoutMs });
      const b = await r.json().catch(() => null) as any;
      const dep = b?.summary?.deposit, wd = b?.summary?.withdraw;
      console.error(`[SB24 CB DIAG cash] ${label}: http=${r.status} tx=${b?.recordsTotal} deposit=${dep} withdraw=${wd} net=${typeof dep === "number" && typeof wd === "number" ? dep - wd : "-"}`);
    } catch (e) {
      console.error(`[SB24 CB DIAG cash] ${label} failed: ${(e as Error).message.slice(0, 80)}`);
    }
  }

  return {
    team: "",
    agentUsername: session.agentUsername,
    reportDate: rangeStart,
    currency: currencyName || (rows[0]?.values?.currencyId != null ? `#${rows[0].values.currencyId}` : null),
    rows,
    totals,
    complete,
    retrievedAt: new Date(),
  };
}

export async function fetchDailyReport(
  cfg: { serverUrl: string; reportEndpoint?: string | null; timeoutMs: number },
  session: { providerState: string | null; agentUsername: string },
  reportDate: string
): Promise<NormalizedDailyReport> {
  return fetchAccountDetailReport(cfg, session, reportDate, reportDate);
}
