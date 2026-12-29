"use client";

// SB24 → Cash Back Report. Per-downline ACCOUNT win/lose detail (the
// provider portal's account detail report, /bff/api/report/accountWinLoseDetail)
// queried over a DATE RANGE — defaults to the trailing week. Same honest
// rules as the Daily Reports: provider values shown exactly as sent, totals
// reconciled server-side (VALID / EMPTY / INCOMPLETE / DISCREPANCY surfaced),
// nothing invented. Visual language matches the Daily Reports ledger:
// header info row → filter card → pinned table with title row + total.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Coins, RefreshCw, Search, KeyRound, CheckCircle2, XCircle, LogOut,
  AlertTriangle, CalendarClock, User, History, Eye, EyeOff, FileSpreadsheet,
} from "lucide-react";
import { AgentSessionInfo, formatDateTime, lastProviderWeek, providerToday, shiftDate } from "./shared";
import { buildCashBackWorkbook } from "@/lib/sb24/sheet-builder";
import { cashBackFor } from "@/lib/sb24/cashback";

// ---------------------------------------------------------------- table chrome

const BASE_BG = "#C6E0B4"; // light green general headers (Daily Reports style)
const WIN_BG = "#F4B6B6";  // win-amount column tint (red family: player wins)
const BET_BG = "#A9D08E";  // bet column tint
const VALID_BG = "#BDD7EE";// valid column tint
const BORDER = "#9DA6B5";
const GRID = "#D9D9D9";

// ---------------------------------------------------------------- types

interface AccountDetailRow {
  downUserId: number | null;
  username: string;
  role: string;
  name: string | null; // provider accountInfo (operator-set display name)
  currency: string | null;
  betAmount: number | null;
  validAmount: number | null;
  amountWin: number | null;
  /** Provider per-row win/lose (`wl`) — the base for cash back. */
  winLoseAmount: number | null;
  commission: number | null;
}

interface AccountDetailResponse {
  state: "VALID" | "EMPTY" | "INCOMPLETE" | "DISCREPANCY";
  discrepancy?: string;
  team: string;
  agentUsername: string;
  rangeUsed: { start: string; end: string };
  currency: string | null;
  rows: AccountDetailRow[];
  complete: boolean;
  providerTotals: Record<string, number | null> | null;
  fetchedAt: string;
}

interface ReportMeta {
  state: AccountDetailResponse["state"];
  discrepancy?: string;
  agentUsername: string;
  team: string;
  rangeUsed: { start: string; end: string };
  currency: string | null;
  complete: boolean;
  providerTotals: Record<string, number | null> | null;
  fetchedAt: string;
}

function fmtNum(v: number | null | undefined): string {
  if (v == null) return "";
  return v.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

/**
 * Currency-aware amount formatting, same convention as the Daily Reports:
 * KHR → whole numbers + ៛ (provider carries rounding dust like .804);
 * USD (or unknown) → 2dp plain. Negatives keep the minus (red via CSS).
 */
function fmtAmount(v: number | null | undefined, currency: string | null | undefined): string {
  if (v == null) return "";
  if ((currency || "").toUpperCase() === "KHR") {
    const rounded = v < 0 ? -Math.round(-v) : Math.round(v);
    return `${rounded.toLocaleString("en-US")}៛`;
  }
  return v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function cellCls(v: number | null): string {
  return v == null ? "text-[#A0A0B2]" : v < 0 ? "text-[#C00000]" : "";
}

const STATE_BADGE: Record<AccountDetailResponse["state"], { label: string; className: string }> = {
  VALID: { label: "Verified", className: "bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]" },
  EMPTY: { label: "Empty range", className: "bg-[#F4F5F7] text-[#6B7280] border-[#E2E8F0]" },
  INCOMPLETE: { label: "Incomplete", className: "bg-[#FFF7ED] text-[#C2410C] border-[#FED7AA]" },
  DISCREPANCY: { label: "Mismatch", className: "bg-[#FEFCE8] text-[#A16207] border-[#FDE68A]" },
};

type SortCol = "username" | "name" | "winLoseAmount" | "cashBack";

export function Sb24CashBackReportPage() {
  // teams (authorized only) via the config API
  const [teams, setTeams] = useState<{ team: string; config: { integrationEnabled: boolean } | null }[]>([]);
  const [selectedTeam, setSelectedTeam] = useState("");
  const [session, setSession] = useState<AgentSessionInfo | null>(null);
  const [sessionLoading, setSessionLoading] = useState(true);

  // step-1 credentials (never persisted)
  const [agentUsername, setAgentUsername] = useState("");
  const [agentPassword, setAgentPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");

  const TODAY = providerToday();
  const lastWeek0 = lastProviderWeek(); // default period = last week (Mon→Sun)
  const [startDate, setStartDate] = useState(lastWeek0.start);
  const [endDate, setEndDate] = useState(lastWeek0.end);

  // step-2 filters + sort
  const [search, setSearch] = useState("");
  // Default order: Win/Lose amount descending (biggest accounts first)
  const [sortCol, setSortCol] = useState<SortCol | null>("winLoseAmount");
  const [sortAsc, setSortAsc] = useState(false);
  // Cash-back percentage (default 5%, editable). The Cash Back column shows
  // the TIER value of the computed amount: raw = win/lose × pct/100.
  const [pct, setPct] = useState("5");

  // report
  const [report, setReport] = useState<AccountDetailResponse | null>(null);
  const [reportLoading, setReportLoading] = useState(false);
  const [reportError, setReportError] = useState("");

  const submittedRef = useRef(false);

  const step = !sessionLoading && !session ? 1 : 2;

  const [meta, setMeta] = useState<ReportMeta | null>(null);
  useEffect(() => {
    if (!report) { setMeta(null); return; }
    setMeta({
      state: report.state,
      discrepancy: report.discrepancy,
      agentUsername: report.agentUsername,
      team: report.team,
      rangeUsed: report.rangeUsed,
      currency: report.currency,
      complete: report.complete,
      providerTotals: report.providerTotals,
      fetchedAt: report.fetchedAt,
    });
  }, [report]);

  // ---------------------------------------------------------------- boot

  const loadTeams = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/sb24/config", { credentials: "include" });
      const data = await res.json();
      if (res.ok && Array.isArray(data.teams)) {
        setTeams(data.teams);
        return data.teams as { team: string; config: { integrationEnabled: boolean } | null }[];
      }
    } catch { /* fallthrough */ }
    return [];
  }, []);

  const restoreSession = useCallback(async (): Promise<AgentSessionInfo | null> => {
    setSessionLoading(true);
    try {
      const res = await fetch("/api/admin/sb24/session", { credentials: "include" });
      const data = await res.json();
      if (res.ok && data?.session) {
        setSession(data.session);
        return data.session;
      }
      setSession(null);
      return null;
    } catch {
      setSession(null);
      return null;
    } finally {
      setSessionLoading(false);
    }
  }, []);

  const fetchReport = useCallback(async (range: { start: string; end: string }) => {
    setReportLoading(true);
    setReportError("");
    try {
      const params = new URLSearchParams({ start: range.start, end: range.end });
      const res = await fetch(`/api/admin/sb24/reports/cash-back?${params.toString()}`, { credentials: "include" });
      const data = await res.json();
      if (res.ok) {
        setReport(data);
      } else {
        setReport(null);
        setReportError(data?.error || "Report retrieval failed");
        if (data?.code === "EXPIRED" || data?.code === "NOT_FOUND" || data?.code === "AUTH_FAILED") {
          await restoreSession();
        }
      }
    } catch (e) {
      setReport(null);
      setReportError(e instanceof Error ? e.message : "Report retrieval failed");
    } finally {
      setReportLoading(false);
    }
  }, [restoreSession]);

  const currentRange = useCallback(() => ({ start: startDate, end: endDate }), [startDate, endDate]);

  useEffect(() => {
    (async () => {
      const t = await loadTeams();
      const sess = await restoreSession();
      if (t.length === 1) setSelectedTeam(t[0].team);
      if (sess) await fetchReport({ start: startDate, end: endDate });
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadTeams, restoreSession, fetchReport]);

  // ---------------------------------------------------------------- session ops

  const handleLogin = async () => {
    if (submittedRef.current) return;
    setFormError("");
    if (!selectedTeam) { setFormError("Select a team"); return; }
    if (!agentUsername.trim() || !agentPassword) {
      setFormError("External agent username and password are required");
      return;
    }
    submittedRef.current = true;
    setSubmitting(true);
    try {
      const res = await fetch("/api/admin/sb24/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ team: selectedTeam, agentUsername: agentUsername.trim(), agentPassword }),
      });
      const data = await res.json();
      if (!res.ok) { setFormError(data?.error || "Agent authentication failed"); return; }
      setAgentPassword("");
      setReportError("");
      await restoreSession();
      setSearch("");
      setSortCol("winLoseAmount");
      setSortAsc(false);
      await fetchReport({ start: startDate, end: endDate });
    } catch (e) {
      setFormError(e instanceof Error ? e.message : "Agent authentication failed");
    } finally {
      submittedRef.current = false;
      setSubmitting(false);
    }
  };

  const disconnect = useCallback(async () => {
    await fetch("/api/admin/sb24/session", { method: "DELETE", credentials: "include" }).catch(() => {});
    setSession(null);
    setReport(null);
    setAgentUsername("");
    setAgentPassword("");
    setFormError("");
    setReportError("");
    setSearch("");
  }, []);

  const switchAgent = async () => {
    submittedRef.current = false;
    setSubmitting(false);
    setSearch("");
    await disconnect();
    setAgentUsername("");
    setAgentPassword("");
  };

  const quickRange = (daysAgo: number) => {
    setStartDate(shiftDate(TODAY, daysAgo));
    setEndDate(shiftDate(TODAY, daysAgo));
  };
  // "Last Week" quick range: previous Monday→Sunday in provider business
  // days (shared lastProviderWeek()) — identical to the other SB24 views.
  const lastWeek = () => {
    const w = lastProviderWeek();
    setStartDate(w.start);
    setEndDate(w.end);
  };
  const isQuickRange = (a: number, b: number): boolean =>
    startDate === shiftDate(TODAY, a) && endDate === shiftDate(TODAY, b);
  const isLastWeek = (): boolean =>
    (() => { const w = lastProviderWeek(); return startDate === w.start && endDate === w.end; })();

  const resetFilters = () => {
    setSearch("");
    setSortCol("winLoseAmount");
    setSortAsc(false);
    void fetchReport(currentRange());
  };

  // ---------------------------------------------------------------- derived view

  // raw = win/lose × pct/100, then the tier ladder (cashback.ts) on the
  // computed amount decides the Cash Back shown.
  const pctNum = (() => {
    const p = Number(pct);
    return Number.isFinite(p) && p > 0 && p <= 100 ? p : 5;
  })();
  const cashBackOf = (r: AccountDetailRow): number | null =>
    r.winLoseAmount == null ? null : cashBackFor((r.winLoseAmount * pctNum) / 100);

  const rowsAll = Array.isArray(report?.rows) ? report!.rows : [];
  const hasFilters = !!search.trim();

  const rowsFiltered = useMemo(() => {
    const rows = rowsAll;
    let list = rows;
    const q = search.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (r) => r.username.toLowerCase().includes(q) || (r.name || "").toLowerCase().includes(q)
      );
    }
    if (sortCol) {
      list = [...list].sort((a, b) => {
        const val = (r: AccountDetailRow) => (sortCol === "cashBack" ? cashBackOf(r) : r.winLoseAmount === undefined ? null : (r[sortCol as keyof AccountDetailRow] as number | string | null));
        const va = val(a), vb = val(b);
        const cmp =
          typeof va === "number" && typeof vb === "number"
            ? va - vb
            : String(va ?? "").localeCompare(String(vb ?? ""), "km");
        return sortAsc ? cmp : -cmp;
      });
    }
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rowsAll, search, sortCol, sortAsc, pctNum]);

  const totals = useMemo(() => {
    const sum = (sel: (r: AccountDetailRow) => number | null) =>
      (Array.isArray(rowsFiltered) ? rowsFiltered : []).reduce((acc, r) => acc + (typeof sel(r) === "number" ? (sel(r) as number) : 0), 0);
    return {
      winLoseAmount: sum((r) => r.winLoseAmount),
      cashBack: sum((r) => cashBackOf(r)),
    };
  }, [rowsFiltered, pctNum]);

  const rangeLabel = `${startDate} → ${endDate}`;

  // Styled Excel export through the SAME builder layer as the Daily Reports
  // export (buildCashBackWorkbook) — title, colored headers, real numeric
  // cells, client total, then the provider summary exactly as sent. The sheet
  // reflects the current view (rows after search/sort) and the active %.
  const exportExcel = async () => {
    if (!report || rowsFiltered.length === 0) return;
    const buf = await buildCashBackWorkbook({
      report: {
        title: "Cash Back Report",
        team: report.team || session?.team || "",
        agentUsername: report.agentUsername || session?.agentUsername || "",
        currency: report.currency,
      },
      rows: rowsFiltered.map((r) => ({
        account: r.username,
        name: r.name,
        wl: r.winLoseAmount,
        cashBack: cashBackOf(r),
      })),
      rangeLabel,
      pct: pctNum,
      totals: { winLoseAmount: totals.winLoseAmount, cashBack: totals.cashBack },
      hasFilters,
      providerTotals: report.providerTotals,
    });
    const blob = new Blob([buf as BlobPart], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    const hhmm = new Date().toTimeString().slice(0, 5).replace(":", "");
    a.download = `sb24-${report.team || "cashback"}-cash-back-${startDate}_${endDate}-${hhmm}.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const needsLogin = !sessionLoading && !session;
  const badge = report ? STATE_BADGE[report.state] : null;

  // ---------------------------------------------------------------- render

  return (
    <div className="space-y-4">
      {/* Header — title, account chip + actions, and the step badges on ONE
          row: everything right of the title lives in a single ml-auto group
          (flex-nowrap) so the badges stay on the title row, right side. */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-[#1D4ED8] to-[#8B5CF6] flex items-center justify-center shadow-[0_6px_16px_rgba(29,78,216,0.28)]">
          <Coins className="w-5 h-5 text-white" />
        </div>
        <h1 className="text-[22px] font-bold text-[#212529]">Cash Back Report</h1>

        <div className="ml-auto flex flex-nowrap items-center gap-2.5 shrink-0">
          {session && !sessionLoading && (
            <>
              <span className="hidden lg:block h-8 w-px bg-[#EAEBF1]" aria-hidden />
              <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#F8FAFC] border border-[#EAEBF1]">
                <span className="text-[12.5px] font-bold text-[#1D4ED8]">{session.team ?? ""}</span>
                <span className="h-3.5 w-px bg-[#D9DEE9]" aria-hidden />
                <User className="w-3.5 h-3.5 text-[#6B7280]" />
                <span className="text-[12.5px] font-semibold text-[#212529] hidden sm:inline">{session.agentUsername ?? ""}</span>
                <CheckCircle2 className="w-3.5 h-3.5 text-[#10B981]" />
              </div>
              <Button variant="outline" size="sm" className="bg-white hidden md:inline-flex" onClick={() => fetchReport(currentRange())} disabled={reportLoading}>
                <RefreshCw className={`w-4 h-4 mr-1.5 ${reportLoading ? "animate-spin" : ""}`} />
                Refresh
              </Button>
              <Button variant="outline" size="sm" className="bg-white hidden xl:inline-flex" onClick={switchAgent}>
                <span className="hidden 2xl:inline">Login Another Agent</span>
                <span className="2xl:hidden">Change Agent</span>
              </Button>
              <Button variant="outline" size="sm" className="bg-white text-[#B91C1C] border-[#FECACA] hover:bg-[#FEF2F2]" onClick={disconnect}>
                <LogOut className="w-4 h-4 mr-1.5" />
                Disconnect
              </Button>
            </>
          )}
        </div>
      </div>

      {reportError && (
        <div className="flex items-center gap-2 p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[13px] text-[#B91C1C]">
          <XCircle className="w-4 h-4" /> {reportError}
        </div>
      )}

      {sessionLoading ? (
        <div className="bg-white rounded-xl border border-[#E2E8F0] p-10 text-center text-[#A0A0B2] text-[13px]">Loading…</div>
      ) : step === 1 ? (
        <LoginCard
          teams={teams.filter((t) => t.config?.integrationEnabled || t.team === selectedTeam)}
          selectedTeam={selectedTeam}
          onTeamChange={setSelectedTeam}
          agentUsername={agentUsername}
          onAgentUsername={setAgentUsername}
          agentPassword={agentPassword}
          onAgentPassword={(v) => setAgentPassword(v)}
          showPassword={showPassword}
          onShowPassword={() => setShowPassword((v) => !v)}
          submitting={submitting}
          error={formError}
          onLogin={handleLogin}
        />
      ) : (
        <>
          {/* Filter section */}
          <div className="bg-white rounded-xl border border-[#E2E8F0] shadow-sm px-4 py-3 sm:px-5">
            {/* Row 1 — period + report action */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-bold text-[#9CA3AF] uppercase tracking-wider w-14 flex-shrink-0">Period</span>
              <div className="relative flex-1 min-w-[130px] max-w-[180px]">
                <CalendarClock className="w-3.5 h-3.5 text-[#A0A0B2] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <Input type="date" value={startDate} max={endDate} onChange={(e) => e.target.value && setStartDate(e.target.value)} className="text-[12.5px] pl-8 bg-white" />
              </div>
              <span className="text-[#C4CBD8] flex-shrink-0">→</span>
              <div className="relative flex-1 min-w-[130px] max-w-[180px]">
                <CalendarClock className="w-3.5 h-3.5 text-[#A0A0B2] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <Input type="date" value={endDate} min={startDate} max={TODAY} onChange={(e) => e.target.value && setEndDate(e.target.value)} className="text-[12.5px] pl-8 bg-white" />
              </div>
              <button onClick={() => quickRange(0)} className={`px-2.5 py-1.5 rounded-md text-[11.5px] font-semibold ${isQuickRange(0, 0) ? "bg-[#1D4ED8]/10 text-[#1D4ED8]" : "text-[#6B7280] hover:bg-[#F4F5F7]"}`}>
                Today
              </button>
              <button onClick={() => quickRange(-1)} className={`px-2.5 py-1.5 rounded-md text-[11.5px] font-semibold ${isQuickRange(-1, -1) ? "bg-[#1D4ED8]/10 text-[#1D4ED8]" : "text-[#6B7280] hover:bg-[#F4F5F7]"}`}>
                Yesterday
              </button>
              <button onClick={() => lastWeek()} className={`px-2.5 py-1.5 rounded-md text-[11.5px] font-semibold ${isLastWeek() ? "bg-[#1D4ED8]/10 text-[#1D4ED8]" : "text-[#6B7280] hover:bg-[#F4F5F7]"}`}>
                Last Week
              </button>
              <Button size="sm" onClick={() => void fetchReport(currentRange())} disabled={reportLoading} className="bg-gradient-to-r from-[#1D4ED8] to-[#8B5CF6] text-white hover:opacity-90 ml-1">
                {reportLoading ? "Loading…" : "Get Report"}
              </Button>
            </div>
            {/* Row 2 — search + cash-back % + actions */}
            <div className="flex flex-wrap items-center gap-2 mt-2.5 pt-2.5 border-t border-[#F1F3F7]">
              <div className="relative flex-1 min-w-[160px] sm:min-w-[220px]">
                <Search className="w-4 h-4 text-[#A0A0B2] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search account or name…" className="pl-8 text-[13px] bg-white" />
              </div>
              {/* Cash-back percentage: default 5% — the tier ladder is applied
                  to the computed amount (raw = win/lose × pct/100). */}
              <div className="flex items-center gap-1.5 flex-shrink-0">
                <Label className="text-[11px] font-bold text-[#9CA3AF] uppercase tracking-wider whitespace-nowrap">Cash Back %</Label>
                <div className="relative w-24">
                  <Input
                    type="number" min={0} max={100} step={0.1}
                    value={pct}
                    onChange={(e) => setPct(e.target.value)}
                    className="text-[13px] bg-white pr-6 tabular-nums"
                  />
                  <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[12px] text-[#6B7280] pointer-events-none">%</span>
                </div>
              </div>
              {hasFilters && (
                <Button variant="outline" size="sm" className="bg-white text-[#1D4ED8] border-[#BFDBFE] hover:bg-[#EFF6FF] flex-shrink-0" onClick={resetFilters}>
                  Reset
                </Button>
              )}
              <div className="ml-auto flex items-center gap-2 flex-shrink-0">
                <span className="text-[11.5px] text-[#9CA3AF] hidden sm:inline">
                  {meta ? `Last retrieval ${formatDateTime(meta.fetchedAt)}` : "No report loaded yet"}
                </span>
                <Button variant="outline" size="sm" className="bg-white flex-shrink-0" onClick={exportExcel} disabled={!report || rowsFiltered.length === 0} title="Excel export (same layout as the Daily Reports export)">
                  <FileSpreadsheet className="w-4 h-4 mr-1.5" /> Excel
                </Button>
              </div>
            </div>
          </div>

          {reportError && (
            <div className="flex items-center gap-2 p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[13px] text-[#B91C1C]">
              <XCircle className="w-4 h-4" /> {reportError}
            </div>
          )}

          {reportLoading && !report && (
            <div className="bg-white rounded-xl border border-[#E2E8F0] p-10 text-center text-[#A0A0B2] text-[13px]">Retrieving report…</div>
          )}

          {/* Table (or empty state) */}
          {report && (report.state !== "EMPTY" || rowsAll.length > 0) && (
            <AccountDetailTable
              meta={meta}
              rows={rowsFiltered}
              totals={totals}
              pct={pctNum}
              onSort={(col) => { if (sortCol === col) setSortAsc(!sortAsc); else { setSortCol(col); setSortAsc(true); } }}
              sortCol={sortCol}
              sortAsc={sortAsc}
              hasFilters={hasFilters}
              rangeLabel={rangeLabel}
            />
          )}

          {report && report.state === "EMPTY" && rowsAll.length === 0 && (
            <div className="bg-white rounded-xl border border-[#E2E8F0] p-10 text-center">
              <History className="w-10 h-10 text-[#E2E8F0] mx-auto mb-3" />
              <p className="text-[14px] font-semibold text-[#495057]">No accounts found</p>
              <p className="text-[12.5px] text-[#6B7280] mt-1">
                The provider returned no downline accounts for {meta?.agentUsername ?? "this agent"} in the selected period.
              </p>
            </div>
          )}
        </>
      )}
    </div>
  );

}

// ---------------------------------------------------------------- StepBadge + LoginCard (Daily Reports style)

// ---------------------------------------------------------------- LoginCard (Daily Reports style)

function LoginCard(props: {
  teams: { team: string }[];
  selectedTeam: string;
  onTeamChange: (t: string) => void;
  agentUsername: string;
  onAgentUsername: (v: string) => void;
  agentPassword: string;
  onAgentPassword: (v: string) => void;
  showPassword: boolean;
  onShowPassword: () => void;
  submitting: boolean;
  error: string;
  onLogin: () => void;
}) {
  const p = props;
  const needsTeamPicker = p.teams.length > 1;
  const onEnter = (e: React.KeyboardEvent) => { if (e.key === "Enter") p.onLogin(); };
  return (
    <div className="max-w-xl bg-white rounded-xl border border-[#E2E8F0] shadow-sm p-6">
      <div className="flex items-center gap-2 mb-1">
        <KeyRound className="w-5 h-5 text-[#1D4ED8]" />
        <h2 className="text-[16px] font-semibold text-[#212529]">Step 1 — Login</h2>
      </div>
      <p className="text-[12.5px] text-[#6B7280] mb-5">
        Sign in with an external agent account to load its account detail (cash back) report.
        Agent credentials are only for SB24 — the password is never stored, and this login is
        shared with the Daily Reports page.
      </p>

      {needsTeamPicker && (
        <div className="mb-4">
          <Label className="text-[12.5px] mb-1 block">Team</Label>
          <select
            value={p.selectedTeam}
            onChange={(e) => p.onTeamChange(e.target.value)}
            className="text-[13px] border border-[#E2E8F0] rounded-lg px-3 py-2 bg-white text-[#495057] w-full"
          >
            <option value="">Select a team…</option>
            {p.teams.map((t) => (
              <option key={t.team} value={t.team}>{t.team}</option>
            ))}
          </select>
        </div>
      )}

      <label className="block mb-4">
        <Label className="text-[12.5px] mb-1 block">External Agent Username</Label>
        <Input value={p.agentUsername} onChange={(e) => p.onAgentUsername(e.target.value)} onKeyDown={onEnter} autoComplete="off" className="text-[13px]" />
      </label>

      <label className="block mb-5">
        <Label className="text-[12.5px] mb-1 block">External Agent Password</Label>
        <div className="relative">
          <Input
            type={p.showPassword ? "text" : "password"}
            value={p.agentPassword}
            onChange={(e) => p.onAgentPassword(e.target.value)}
            onKeyDown={onEnter}
            autoComplete="new-password"
            className="text-[13px] pr-9"
          />
          <button
            type="button"
            onClick={p.onShowPassword}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#A0A0B2] hover:text-[#6B7280]"
            title={p.showPassword ? "Hide password" : "Show password"}
          >
            {p.showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        </div>
      </label>

      {p.error && (
        <div className="text-[12.5px] text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-3 py-2 mb-4">
          {p.error}
        </div>
      )}
      <Button
        onClick={p.onLogin}
        disabled={p.submitting}
        className="bg-gradient-to-r from-[#1D4ED8] to-[#8B5CF6] text-white hover:opacity-90"
      >
        {p.submitting ? "Signing in…" : "Sign in"}
      </Button>
    </div>
  );
}

// ---------------------------------------------------------------- table

function AccountDetailTable(props: {
  meta: ReportMeta | null;
  rows: AccountDetailRow[];
  totals: { winLoseAmount: number; cashBack: number };
  pct: number;
  sortCol: SortCol | null;
  sortAsc: boolean;
  onSort: (col: SortCol) => void;
  hasFilters: boolean;
  rangeLabel: string;
}) {
  const p = props;

  const numTH = (bg: string, label: string, sortKey: SortCol) => (
    <th
      onClick={() => p.onSort(sortKey)}
      className={`cursor-pointer select-none ${p.sortCol === sortKey ? "underline" : ""}`}
      style={{ background: bg, border: `1px solid ${BORDER}`, padding: "4px 8px", fontWeight: 700, color: "#1A1D27", minWidth: 120 }}
    >
      {label}
    </th>
  );

  const cashBackCls = (v: number | null) => (v != null && v > 0 ? "text-[#17212B] font-semibold" : cellCls(v));

  return (
    <>
      {/* INCOMPLETE warning (only the abnormal states get a panel) */}
      {p.meta && p.meta.complete === false && (
        <div className="flex items-start gap-2.5 p-4 rounded-lg bg-[#FFF7ED] border border-[#FED7AA]">
          <AlertTriangle className="w-4 h-4 text-[#C2410C] flex-shrink-0 mt-0.5" />
          <p className="text-[12.5px] text-[#9A3412] leading-relaxed">
            The provider reported incomplete data (missing pages). All loaded values are shown
            exactly as received; nothing is padded. Try Refresh or Get Report.
          </p>
        </div>
      )}

      {p.meta && p.meta.state === "DISCREPANCY" && p.meta.discrepancy && (
        <div className="flex items-start gap-2.5 p-4 rounded-lg bg-[#FEFCE8] border border-[#FDE68A]">
          <AlertTriangle className="w-4 h-4 text-[#A16207] flex-shrink-0 mt-0.5" />
          <p className="text-[12.5px] text-[#A16207] leading-relaxed">{p.meta.discrepancy}</p>
        </div>
      )}

      <div className="bg-white border overflow-x-auto" style={{ borderColor: BORDER, borderRadius: 6 }}>
        <table className="w-full text-[12px]" style={{ borderCollapse: "collapse", minWidth: 760 }}>
          <thead>
            {/* Title row */}
            <tr>
              <th colSpan={3} className="text-left" style={{ padding: "6px 10px", fontSize: 15, fontWeight: 700, borderBottom: `1px solid ${BORDER}`, color: "#1A1D27" }}>
                Cash Back Report{p.meta?.team ? ` — ${p.meta.team}` : ""}{p.meta?.agentUsername ? ` / ${p.meta.agentUsername}` : ""}
                {p.meta?.currency ? <span className="ml-2 text-[11.5px] font-semibold text-[#6B7280]">({p.meta.currency})</span> : null}
              </th>
              <th colSpan={2} className="text-right" style={{ padding: "6px 10px", fontSize: 13, fontWeight: 700, borderBottom: `1px solid ${BORDER}`, color: "#1A1D27" }}>
                {p.rangeLabel} · Cash Back {p.pct}%
              </th>
            </tr>
            {/* Group header row */}
            <tr>
              <th className="text-center" style={{ background: BASE_BG, border: `1px solid ${BORDER}`, padding: "4px 8px", fontWeight: 700, color: "#1A1D27", width: 52 }}>NO.</th>
              <th
                onClick={() => p.onSort("username")}
                className={`cursor-pointer select-none ${p.sortCol === "username" ? "underline" : ""}`}
                style={{ background: BASE_BG, border: `1px solid ${BORDER}`, padding: "4px 8px", fontWeight: 700, color: "#1A1D27", minWidth: 140 }}
              >Account</th>
              <th
                onClick={() => p.onSort("name")}
                className={`cursor-pointer select-none ${p.sortCol === "name" ? "underline" : ""}`}
                style={{ background: BASE_BG, border: `1px solid ${BORDER}`, padding: "4px 8px", fontWeight: 700, color: "#1A1D27", minWidth: 160 }}
              >Name</th>
              {numTH(WIN_BG, "Win/Lose (Upline)", "winLoseAmount")}
              {numTH(BET_BG, `Cash Back (${p.pct}%)`, "cashBack")}
            </tr>
          </thead>
          <tbody>
            {p.rows.map((r, i) => {
              const cb = r.winLoseAmount == null ? null : cashBackFor((r.winLoseAmount * p.pct) / 100);
              return (
                <tr key={`${r.downUserId}-${r.username}-${i}`} className="hover:bg-[#F2F7EC]">
                  <td className="text-center text-[#6B7280]" style={{ border: `1px solid ${GRID}`, padding: "3px 6px" }}>{i + 1}</td>
                  <td className="font-semibold text-[#17212B]" style={{ border: `1px solid ${GRID}`, padding: "3px 8px" }}>{r.username}</td>
                  <td style={{ border: `1px solid ${GRID}`, padding: "3px 8px", maxWidth: 240 }} className="text-[#495057]">
                    <span className="block truncate" title={r.name || undefined}>{r.name || ""}</span>
                  </td>
                  <td className={`text-right tabular-nums font-semibold ${cellCls(r.winLoseAmount)}`} style={{ border: `1px solid ${GRID}`, padding: "3px 8px" }}>{fmtAmount(r.winLoseAmount, p.meta?.currency)}</td>
                  <td className={`text-right tabular-nums ${cashBackCls(cb)}`} style={{ border: `1px solid ${GRID}`, padding: "3px 8px", background: cb != null && cb < 0 ? "#FFE7E7" : undefined }}>{fmtAmount(cb, p.meta?.currency)}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr style={{ background: "#F1F3F7" }}>
              <td colSpan={3} className="text-right font-bold" style={{ border: `1px solid ${BORDER}`, padding: "3px 8px", background: BASE_BG }}>
                Total{p.hasFilters ? " (filtered)" : ""} — {p.rows.length} accounts
              </td>
              <td className={`text-right tabular-nums font-semibold ${cellCls(p.totals.winLoseAmount)}`} style={{ border: `1px solid ${BORDER}`, padding: "3px 8px", background: WIN_BG }}>{fmtAmount(p.totals.winLoseAmount, p.meta?.currency)}</td>
              <td className={`text-right tabular-nums font-semibold ${cashBackCls(p.totals.cashBack)}`} style={{ border: `1px solid ${BORDER}`, padding: "3px 8px", background: BET_BG }}>{fmtAmount(p.totals.cashBack, p.meta?.currency)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </>
  );
}

export default Sb24CashBackReportPage;
