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
  AlertTriangle, Download, CalendarClock, ArrowRight, User, History, Eye, EyeOff,
} from "lucide-react";
import { AgentSessionInfo, formatDateTime, providerToday, shiftDate } from "./shared";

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
function cellCls(v: number | null): string {
  return v == null ? "text-[#A0A0B2]" : v < 0 ? "text-[#C00000]" : "";
}

const STATE_BADGE: Record<AccountDetailResponse["state"], { label: string; className: string }> = {
  VALID: { label: "Verified", className: "bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]" },
  EMPTY: { label: "Empty range", className: "bg-[#F4F5F7] text-[#6B7280] border-[#E2E8F0]" },
  INCOMPLETE: { label: "Incomplete", className: "bg-[#FFF7ED] text-[#C2410C] border-[#FED7AA]" },
  DISCREPANCY: { label: "Mismatch", className: "bg-[#FEFCE8] text-[#A16207] border-[#FDE68A]" },
};

type SortCol = "username" | "name" | "betAmount" | "validAmount" | "amountWin" | "commission";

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
  const [startDate, setStartDate] = useState(shiftDate(TODAY, -6));
  const [endDate, setEndDate] = useState(TODAY);

  // step-2 filters + sort
  const [search, setSearch] = useState("");
  const [sortCol, setSortCol] = useState<SortCol | null>(null);
  const [sortAsc, setSortAsc] = useState(true);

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
      await restoreSession();
      setSearch("");
      setSortCol(null);
      setSortAsc(true);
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
  const lastWeek = () => { setStartDate(shiftDate(TODAY, -6)); setEndDate(TODAY); };
  const isQuickRange = (a: number, b: number): boolean =>
    startDate === shiftDate(TODAY, a) && endDate === shiftDate(TODAY, b);
  const isLastWeek = (): boolean =>
    startDate === shiftDate(TODAY, -6) && endDate === TODAY;

  const resetFilters = () => {
    setSearch("");
    setSortCol(null);
    setSortAsc(true);
    void fetchReport(currentRange());
  };

  // ---------------------------------------------------------------- derived view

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
        const va = a[sortCol], vb = b[sortCol];
        const cmp =
          typeof va === "number" && typeof vb === "number"
            ? va - vb
            : String(va ?? "").localeCompare(String(vb ?? ""), "km");
        return sortAsc ? cmp : -cmp;
      });
    }
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rowsAll, search, sortCol, sortAsc]);

  const totals = useMemo(() => {
    const sum = (sel: (r: AccountDetailRow) => number | null) =>
      (Array.isArray(rowsFiltered) ? rowsFiltered : []).reduce((acc, r) => acc + (typeof sel(r) === "number" ? (sel(r) as number) : 0), 0);
    return {
      betAmount: sum((r) => r.betAmount),
      validAmount: sum((r) => r.validAmount),
      amountWin: sum((r) => r.amountWin),
      commission: sum((r) => r.commission),
    };
  }, [rowsFiltered]);

  const rangeLabel = `${startDate} → ${endDate}`;

  const downloadCsv = () => {
    if (!report || rowsFiltered.length === 0) return;
    const esc = (v: unknown) => {
      const s = v == null ? "" : String(v);
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [
      ["NO.", "Account", "Name", "Role", "Currency", "Bet Amount", "Valid Amount", "Win Amount", "Commission"].join(","),
      ...rowsFiltered.map((r, i) =>
        [i + 1, r.username, r.name ?? "", r.role, r.currency ?? "", r.betAmount ?? "", r.validAmount ?? "", r.amountWin ?? "", r.commission ?? ""].map(esc).join(",")
      ),
      ["", "Total", "", "", "", totals.betAmount, totals.validAmount, totals.amountWin, totals.commission].map(esc).join(","),
    ];
    const blob = new Blob(["\uFEFF" + lines.join("\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `sb24-cash-back-${startDate}_to_${endDate}${hasFilters ? "-filtered" : ""}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const needsLogin = !sessionLoading && !session;
  const badge = report ? STATE_BADGE[report.state] : null;

  // ---------------------------------------------------------------- render

  return (
    <div className="space-y-4">
      {/* Header — title + account chip + actions on one row */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-[#1D4ED8] to-[#8B5CF6] flex items-center justify-center shadow-[0_6px_16px_rgba(29,78,216,0.28)]">
          <Coins className="w-5 h-5 text-white" />
        </div>
        <h1 className="text-[22px] font-bold text-[#212529]">Cash Back Report</h1>

        {step === 2 && !sessionLoading && (
          <div className="flex flex-wrap items-center gap-2.5 ml-1">
            <span className="hidden sm:block h-8 w-px bg-[#EAEBF1]" aria-hidden />
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#F8FAFC] border border-[#EAEBF1]">
              <span className="text-[12.5px] font-bold text-[#1D4ED8]">{session?.team ?? ""}</span>
              <span className="h-3.5 w-px bg-[#D9DEE9]" aria-hidden />
              <User className="w-3.5 h-3.5 text-[#6B7280]" />
              <span className="text-[12.5px] font-semibold text-[#212529]">{session?.agentUsername ?? ""}</span>
              <CheckCircle2 className="w-3.5 h-3.5 text-[#10B981]" />
            </div>
            <Button variant="outline" size="sm" className="bg-white" onClick={() => fetchReport(currentRange())} disabled={reportLoading}>
              <RefreshCw className={`w-4 h-4 mr-1.5 ${reportLoading ? "animate-spin" : ""}`} />
              Refresh
            </Button>
            <Button variant="outline" size="sm" className="bg-white" onClick={switchAgent}>
              Login Another Agent
            </Button>
            <Button variant="outline" size="sm" className="bg-white text-[#B91C1C] border-[#FECACA] hover:bg-[#FEF2F2]" onClick={disconnect}>
              <LogOut className="w-4 h-4 mr-1.5" />
              Disconnect
            </Button>
          </div>
        )}

        {step === 1 && (
          <div className="ml-auto flex items-center gap-2">
            <StepBadge n={1} label="Login" active done={false} />
            <ArrowRight className="w-4 h-4 text-[#C4CBD8]" />
            <StepBadge n={2} label="Cash Back Report" active={false} done={false} />
          </div>
        )}
        {step === 2 && (
          <div className="ml-auto flex items-center gap-2">
            <StepBadge n={1} label="Login" active={false} done />
            <ArrowRight className="w-4 h-4 text-[#C4CBD8]" />
            <StepBadge n={2} label="Cash Back Report" active done={false} />
          </div>
        )}
      </div>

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
                Last 7 Days
              </button>
              <Button size="sm" onClick={() => void fetchReport(currentRange())} disabled={reportLoading} className="bg-gradient-to-r from-[#1D4ED8] to-[#8B5CF6] text-white hover:opacity-90 ml-1">
                {reportLoading ? "Loading…" : "Get Report"}
              </Button>
            </div>
            {/* Row 2 — search + actions */}
            <div className="flex flex-wrap items-center gap-2 mt-2.5 pt-2.5 border-t border-[#F1F3F7]">
              <div className="relative flex-1 min-w-[160px] sm:min-w-[220px]">
                <Search className="w-4 h-4 text-[#A0A0B2] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search account or name…" className="pl-8 text-[13px] bg-white" />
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
                <Button variant="outline" size="sm" className="bg-white flex-shrink-0" onClick={downloadCsv} disabled={!report || rowsFiltered.length === 0}>
                  <Download className="w-4 h-4 mr-1.5" /> CSV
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

function StepBadge(props: { n: number; label: string; active: boolean; done: boolean }) {
  return (
    <div
      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12px] font-semibold border ${
        props.active
          ? "bg-[#1D4ED8]/10 text-[#1D4ED8] border-[#BFDBFE]"
          : props.done
            ? "bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]"
            : "bg-[#F4F5F7] text-[#9CA3AF] border-[#E2E8F0]"
      }`}
    >
      <span
        className={`w-[18px] h-[18px] rounded-full flex items-center justify-center text-[10px] ${
          props.active ? "bg-[#1D4ED8] text-white" : props.done ? "bg-[#10B981] text-white" : "bg-[#C4CBD8] text-white"
        }`}
      >
        {props.done ? "✓" : props.n}
      </span>
      {props.label}
    </div>
  );
}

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
  totals: { betAmount: number; validAmount: number; amountWin: number; commission: number };
  sortCol: SortCol | null;
  sortAsc: boolean;
  onSort: (col: SortCol) => void;
  hasFilters: boolean;
  rangeLabel: string;
}) {
  const p = props;
  const badge = p.meta ? STATE_BADGE[p.meta.state] : null;

  const numTH = (bg: string, label: string, sortKey: SortCol) => (
    <th
      onClick={() => p.onSort(sortKey)}
      className={`cursor-pointer select-none ${p.sortCol === sortKey ? "underline" : ""}`}
      style={{ background: bg, border: `1px solid ${BORDER}`, padding: "4px 8px", fontWeight: 700, color: "#1A1D27", minWidth: 110 }}
    >
      {label}
    </th>
  );

  const sumChip = (label: string, v: unknown) => (
    <div className="flex flex-col">
      <span className="text-[10.5px] text-[#9CA3AF] uppercase tracking-wide">{label}</span>
      <span className="text-[12.5px] font-bold text-[#212529] tabular-nums">
        {typeof v === "number" ? fmtNum(v) : (v == null ? "—" : String(v))}
      </span>
    </div>
  );

  return (
    <>
      {/* Report header info strip — state + provider summary (as sent) */}
      {p.meta && (
        <div className="bg-[#F8FAFC] rounded-xl border border-[#EEF0F5] px-4 py-2.5 flex flex-wrap items-center gap-x-7 gap-y-1.5">
          <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11.5px] font-semibold border ${badge?.className ?? ""}`}>
            {badge?.label}
          </span>
          {p.meta.discrepancy && <span className="text-[12px] text-[#A16207] max-w-[420px] truncate" title={p.meta.discrepancy}>{p.meta.discrepancy}</span>}
          {p.meta.complete === false && (
            <span className="text-[12px] text-[#C2410C] flex items-center gap-1">
              <AlertTriangle className="w-3.5 h-3.5" /> Pagination ended early — rows may be missing
            </span>
          )}
          {p.meta.providerTotals && (
            <>
              {sumChip("Turn Over", p.meta.providerTotals.turnOver)}
              {sumChip("Valid Amount", p.meta.providerTotals.validAmount)}
              {sumChip("Win Lose", p.meta.providerTotals.winLose)}
              {sumChip("Commission", p.meta.providerTotals.commission)}
            </>
          )}
        </div>
      )}

      {p.meta && p.meta.state === "DISCREPANCY" && p.meta.discrepancy && (
        <div className="flex items-start gap-2.5 p-4 rounded-lg bg-[#FEFCE8] border border-[#FDE68A]">
          <AlertTriangle className="w-4 h-4 text-[#A16207] flex-shrink-0 mt-0.5" />
          <p className="text-[12.5px] text-[#A16207] leading-relaxed">{p.meta.discrepancy}</p>
        </div>
      )}

      <div className="bg-white border overflow-x-auto" style={{ borderColor: BORDER, borderRadius: 6 }}>
        <table className="w-full text-[12px]" style={{ borderCollapse: "collapse", minWidth: 900 }}>
          <thead>
            {/* Title row */}
            <tr>
              <th colSpan={4} className="text-left" style={{ padding: "6px 10px", fontSize: 15, fontWeight: 700, borderBottom: `1px solid ${BORDER}`, color: "#1A1D27" }}>
                Cash Back Report{p.meta?.team ? ` — ${p.meta.team}` : ""}{p.meta?.agentUsername ? ` / ${p.meta.agentUsername}` : ""}
                {p.meta?.currency ? <span className="ml-2 text-[11.5px] font-semibold text-[#6B7280]">({p.meta.currency})</span> : null}
              </th>
              <th colSpan={5} className="text-right" style={{ padding: "6px 10px", fontSize: 13, fontWeight: 700, borderBottom: `1px solid ${BORDER}`, color: "#1A1D27" }}>
                {p.rangeLabel}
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
              <th className="text-center" style={{ background: BASE_BG, border: `1px solid ${BORDER}`, padding: "4px 8px", fontWeight: 700, color: "#1A1D27", minWidth: 90 }}>Role</th>
              {numTH(BET_BG, "Bet Amount", "betAmount")}
              {numTH(VALID_BG, "Valid Amount", "validAmount")}
              {numTH(WIN_BG, "Win Amount", "amountWin")}
              {numTH(VALID_BG, "Commission", "commission")}
            </tr>
          </thead>
          <tbody>
            {p.rows.map((r, i) => (
              <tr key={`${r.downUserId}-${r.username}-${i}`} className="hover:bg-[#F2F7EC]">
                <td className="text-center text-[#6B7280]" style={{ border: `1px solid ${GRID}`, padding: "3px 6px" }}>{i + 1}</td>
                <td className="font-semibold text-[#17212B]" style={{ border: `1px solid ${GRID}`, padding: "3px 8px" }}>{r.username}</td>
                <td style={{ border: `1px solid ${GRID}`, padding: "3px 8px", maxWidth: 240 }} className="text-[#495057]">
                  <span className="block truncate" title={r.name || undefined}>{r.name || ""}</span>
                </td>
                <td className="text-center text-[#495057]" style={{ border: `1px solid ${GRID}`, padding: "3px 8px" }}>{r.role}</td>
                <td className={`text-right tabular-nums ${cellCls(r.betAmount)}`} style={{ border: `1px solid ${GRID}`, padding: "3px 8px" }}>{fmtNum(r.betAmount)}</td>
                <td className={`text-right tabular-nums ${cellCls(r.validAmount)}`} style={{ border: `1px solid ${GRID}`, padding: "3px 8px" }}>{fmtNum(r.validAmount)}</td>
                <td className={`text-right tabular-nums font-semibold ${cellCls(r.amountWin)}`} style={{ border: `1px solid ${GRID}`, padding: "3px 8px" }}>{fmtNum(r.amountWin)}</td>
                <td className={`text-right tabular-nums ${cellCls(r.commission)}`} style={{ border: `1px solid ${GRID}`, padding: "3px 8px" }}>{fmtNum(r.commission)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr style={{ background: "#F1F3F7" }}>
              <td colSpan={4} className="text-right font-bold" style={{ border: `1px solid ${BORDER}`, padding: "3px 8px", background: BASE_BG }}>
                Total{p.hasFilters ? " (filtered)" : ""} — {p.rows.length} accounts
              </td>
              <td className={`text-right tabular-nums font-semibold ${cellCls(p.totals.betAmount)}`} style={{ border: `1px solid ${BORDER}`, padding: "3px 8px", background: BET_BG }}>{fmtNum(p.totals.betAmount)}</td>
              <td className={`text-right tabular-nums font-semibold ${cellCls(p.totals.validAmount)}`} style={{ border: `1px solid ${BORDER}`, padding: "3px 8px", background: VALID_BG }}>{fmtNum(p.totals.validAmount)}</td>
              <td className={`text-right tabular-nums font-semibold ${cellCls(p.totals.amountWin)}`} style={{ border: `1px solid ${BORDER}`, padding: "3px 8px", background: WIN_BG }}>{fmtNum(p.totals.amountWin)}</td>
              <td className={`text-right tabular-nums font-semibold ${cellCls(p.totals.commission)}`} style={{ border: `1px solid ${BORDER}`, padding: "3px 8px", background: VALID_BG }}>{fmtNum(p.totals.commission)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </>
  );
}

export default Sb24CashBackReportPage;
