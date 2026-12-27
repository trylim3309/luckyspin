"use client";

// SB24 → Daily Reports. Two-step flow:
//   1. Login with the external agent account (not an admin login — admin web
//      session is separate; these credentials only authenticate with the
//      partner and are never persisted).
//   2. On success, ALL of today's report loads automatically — every downline
//      row for the provider business day — with filters (search, column sort,
//      page size, reset) and a compact date switcher that refetches on change.
// No report data is shown before successful authentication, and the retrieval
// timestamp is always visible (stale data is never dressed up as fresh).

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  CalendarClock, RefreshCw, Eye, EyeOff, Download, LogOut,
  ArrowLeftRight, ArrowLeft, ArrowRight, Search, KeyRound,
  CheckCircle2, XCircle, AlertTriangle, History, User,
} from "lucide-react";
import {
  AgentSessionInfo,
  formatDateTime,
  providerToday,
  shiftDate,
} from "./shared";

type ReportState = "VALID" | "VALID_ZERO" | "EMPTY" | "INCOMPLETE" | "DISCREPANCY";

interface DailyReportResponse {
  state: ReportState;
  discrepancy?: string;
  fetchedAt: string;
  report: {
    start?: string;
    end?: string;
    team?: string;
    agentUsername?: string;
    reportDate?: string;
    currency: string | null;
    rows: { id?: string; values: Record<string, string | number | null> }[];
    totals: Record<string, number | null>;
    complete: boolean;
    retrievedAt: string;
  } | null;
}

const TODAY = providerToday();

export function Sb24DailyReportsPage() {
  // Available teams (authorized only, from the config API).
  const [teams, setTeams] = useState<{ team: string; config: { integrationEnabled: boolean; connectionStatus: string; serverUrl: string | null } | null }[]>([]);
  const [selectedTeam, setSelectedTeam] = useState("");
  const [session, setSession] = useState<AgentSessionInfo | null>(null);
  const [sessionLoading, setSessionLoading] = useState(true);

  // agent credentials (never persisted)
  const [agentUsername, setAgentUsername] = useState("");
  const [agentPassword, setAgentPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  // datetime range (datetime-local "YYYY-MM-DDTHH:mm"); defaults to the whole
  // provider business day so a plain login gives all of today's report
  const [startDt, setStartDt] = useState(`${TODAY}T00:00`);
  const [endDt, setEndDt] = useState(`${TODAY}T23:59`);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");

  // report state
  const [reportRangeUsed, setReportRangeUsed] = useState({ start: `${TODAY} 00:00`, end: `${TODAY} 23:59` });
  const [report, setReport] = useState<DailyReportResponse | null>(null);
  const [reportLoading, setReportLoading] = useState(false);
  const [reportError, setReportError] = useState("");

  // step-2 filters
  const [search, setSearch] = useState("");
  const [transTypeFilter, setTransTypeFilter] = useState<"all" | "D" | "W">("all");
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortAsc, setSortAsc] = useState(true);
  const [pageSize, setPageSize] = useState(25);
  const [page, setPage] = useState(0);
  const submittedRef = useRef(false); // prevents duplicate submissions

  const loadTeams = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/sb24/config", { credentials: "include" });
      const data = await res.json();
      if (res.ok && Array.isArray(data.teams)) {
        setTeams(data.teams);
        return data.teams as { team: string }[];
      }
    } catch { /* fallthrough */ }
    return [];
  }, []);

  const restoreSession = useCallback(async () => {
    setSessionLoading(true);
    try {
      const res = await fetch("/api/admin/sb24/session", { credentials: "include" });
      const data = await res.json();
      if (res.ok && data?.session) {
        setSession(data.session);
        return data.session as AgentSessionInfo;
      } else {
        setSession(null);
        return null;
      }
    } catch {
      setSession(null);
      return null;
    } finally {
      setSessionLoading(false);
    }
  }, []);

  // ------------------------------------------------------------------
  // Report fetch (step 2): today by default; date switch auto-refetches
  // ------------------------------------------------------------------

  const fetchReport = useCallback(async (range: { start: string; end: string }, opts?: { transType?: string; search?: string }) => {
    setReportLoading(true);
    setReportError("");
    const params = new URLSearchParams({ start: range.start.split("T")[0], end: range.end.split("T")[0], start_time: range.start.split("T")[1] ?? "", end_time: range.end.split("T")[1] ?? "" });
    if (opts?.transType && opts.transType !== "all") params.set("trans_type", opts.transType);
    if (opts?.search && opts.search.trim()) params.set("search", opts.search.trim());
    try {
      const res = await fetch(`/api/admin/sb24/reports/cash?${params.toString()}`, {
        credentials: "include",
      });
      const data = await res.json();
      if (res.ok) {
        setReport(data);
        setReportRangeUsed({ start: range.start.replace("T", " "), end: range.end.replace("T", " ") });
        setPage(0);
      } else {
        setReport(null);
        setReportError(data?.error || "Report retrieval failed");
        // Session-level failures drop back to step 1.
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

  // Mount: load teams, restore any active agent session, then — when a
  // session is resumed after a page reload — refetch today's report so the
  // table is never left empty.
  useEffect(() => {
    (async () => {
      const t = await loadTeams();
      const sess = await restoreSession();
      if (t.length === 1) setSelectedTeam(t[0].team);
      if (sess) await fetchReport({ start: `${providerToday()}T00:00`, end: `${providerToday()}T23:59` });
    })();
  }, [loadTeams, restoreSession, fetchReport]);

  // ------------------------------------------------------------------
  // Step 1 → login → immediately show ALL of today's report
  // ------------------------------------------------------------------

  const handleLogin = async () => {
    if (submittedRef.current) return; // no duplicate submissions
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
      if (!res.ok) {
        setFormError(data?.error || "Agent authentication failed");
        return;
      }
      // credentials live only inside this call — drop immediately
      setAgentPassword("");
      await restoreSession();
      // clear all previous filters from any earlier view
      setSearch("");
      setSortKey(null);
      setSortAsc(true);
      setPage(0);
      // step 2 starts at the whole provider business day, no extra click
      setStartDt(`${TODAY}T00:00`);
      setEndDt(`${TODAY}T23:59`);
      await fetchReport({ start: `${TODAY}T00:00`, end: `${TODAY}T23:59` });
    } catch (e) {
      setFormError(e instanceof Error ? e.message : "Agent authentication failed");
    } finally {
      submittedRef.current = false;
      setSubmitting(false);
    }
  };

  // ------------------------------------------------------------------
  // Disconnect / switch
  // ------------------------------------------------------------------

  const disconnect = useCallback(async () => {
    await fetch("/api/admin/sb24/session", { method: "DELETE", credentials: "include" }).catch(() => {});
    setSession(null);
    setReport(null);
    setAgentUsername("");
    setAgentPassword("");
    setFormError("");
    setReportError("");
    setSearch("");
    setPage(0);
    setSortKey(null);
  }, []);

  const switchAgent = async () => {
    // cancel pending context; returns to step 1 without touching the team config
    submittedRef.current = false;
    setSubmitting(false);
    setSearch("");
    await disconnect();
    setAgentUsername("");
    setAgentPassword("");
  };

  const resetFilters = () => {
    setSearch("");
    setTransTypeFilter("all");
    setSortKey(null);
    setSortAsc(true);
    setPage(0);
    // server-side filters cleared → refetch the unfiltered range
    void fetchReport({ start: startDt, end: endDt }, { transType: "all", search: "" });
  };

  // server-side account search: debounced refetch (provider search_field)
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onSearchInput = (v: string) => {
    setSearch(v);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => {
      void fetchReport({ start: startDt, end: endDt }, { transType: transTypeFilter, search: v });
    }, 550);
  };

  // ------------------------------------------------------------------
  // Derived table data
  // ------------------------------------------------------------------

  const teamOptions = useMemo(
    () => teams.filter((t) => t.config?.integrationEnabled || t.team === selectedTeam),
    [teams, selectedTeam]
  );

  const columns = useMemo(() => {
    if (!report?.report) return [] as string[];
    const set = new Set<string>();
    for (const r of report.report.rows) {
      for (const k of Object.keys(r.values)) set.add(k);
    }
    return Array.from(set);
  }, [report]);

  const rowsFiltered = useMemo(() => {
    if (!report?.report) return [];
    let r = report.report.rows;
    if (sortKey) {
      r = [...r].sort((a, b) => {
        const va = a.values[sortKey], vb = b.values[sortKey];
        const na = typeof va === "number" ? va : NaN;
        const nb = typeof vb === "number" ? vb : NaN;
        if (!Number.isNaN(na) && !Number.isNaN(nb)) return sortAsc ? na - nb : nb - na;
        return sortAsc
          ? String(va ?? "").localeCompare(String(vb ?? ""))
          : String(vb ?? "").localeCompare(String(va ?? ""));
      });
    }
    return r;
  }, [report, sortKey, sortAsc]);

  const pageCount = Math.max(1, Math.ceil(rowsFiltered.length / pageSize));
  const safePage = Math.min(page, pageCount - 1);
  const pageRows = rowsFiltered.slice(safePage * pageSize, safePage * pageSize + pageSize);

  // ------------------------------------------------------------------
  // Exports (exact displayed scope: current filters + sort)
  // ------------------------------------------------------------------

  const exportRows = () =>
    rowsFiltered.map((r) => {
      const o: Record<string, string | number | null> = {};
      for (const c of columns) o[c] = r.values[c] ?? null;
      return o;
    });

  const exportCsv = () => {
    const head = columns.join(",");
    const lines = exportRows().map((o) =>
      columns.map((c) => {
        const v = o[c];
        const s = v == null ? "" : String(v);
        return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
      }).join(",")
    );
    downloadFile(
      `sb24-${reportRangeUsed.start.split(" ")[0]}-daily.csv`,
      [head, ...lines].join("\n"),
      "text/csv;charset=utf-8"
    );
  };

  const exportExcel = async () => {
    const XLSX = await import("xlsx");
    const ws = XLSX.utils.json_to_sheet(exportRows(), { header: columns });
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Daily");
    XLSX.writeFile(wb, `sb24-${reportRangeUsed.start.split(" ")[0]}-daily.xlsx`);
  };

  const downloadFile = (name: string, content: string, type: string) => {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    URL.revokeObjectURL(url);
  };

  // ------------------------------------------------------------------

  const step = !session ? 1 : 2;

  // Highlights the Today/Yesterday quick button when the range matches it exactly.
  const isQuickRange = (daysAgo: number) => {
    const d = shiftDate(TODAY, daysAgo);
    return startDt === `${d}T00:00` && endDt === `${d}T23:59`;
  };

  return (
    <div className="space-y-5">
      {/* Header — clean: title + account section (step 2) or stepper (step 1) */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-[#1D4ED8] to-[#8B5CF6] flex items-center justify-center shadow-[0_6px_16px_rgba(29,78,216,0.28)]">
          <CalendarClock className="w-5 h-5 text-white" />
        </div>
        <div>
          <h1 className="text-[22px] font-bold text-[#212529]">Daily Reports</h1>
        </div>

        {step === 2 && !sessionLoading && (
          <div className="flex items-center gap-2.5 ml-1">
            <span
              className="hidden sm:block h-8 w-px bg-[#EAEBF1]"
              aria-hidden
            />
            {/* Account chip: team · agent */}
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#F8FAFC] border border-[#EAEBF1]">
              <span className="text-[12.5px] font-bold text-[#1D4ED8]">{session?.team ?? ""}</span>
              <span className="h-3.5 w-px bg-[#D9DEE9]" aria-hidden />
              <User className="w-3.5 h-3.5 text-[#6B7280]" />
              <span className="text-[12.5px] font-semibold text-[#212529]">{session?.agentUsername ?? ""}</span>
              <CheckCircle2 className="w-3.5 h-3.5 text-[#10B981]" />
            </div>
            {/* Account actions sit on the same row as the team/user chip */}
            <Button
              variant="outline" size="sm" className="bg-white"
              onClick={() => fetchReport({ start: startDt, end: endDt })}
              disabled={reportLoading}
            >
              <RefreshCw className={`w-4 h-4 mr-1.5 ${reportLoading ? "animate-spin" : ""}`} />
              Refresh
            </Button>
            <Button variant="outline" size="sm" className="bg-white" onClick={switchAgent}>
              <ArrowLeftRight className="w-4 h-4 mr-1.5" />
              Login Another Agent
            </Button>
            <Button
              variant="outline" size="sm"
              className="bg-white text-[#B91C1C] border-[#FECACA] hover:bg-[#FEF2F2]"
              onClick={disconnect}
            >
              <LogOut className="w-4 h-4 mr-1.5" />
              Disconnect
            </Button>
          </div>
        )}

        {step === 1 && (
          <div className="ml-auto flex items-center gap-2">
            <StepBadge n={1} label="Login" active done={false} />
            <ArrowRight className="w-4 h-4 text-[#C4CBD8]" />
            <StepBadge n={2} label="Today's Report" active={false} done={false} />
          </div>
        )}
      </div>

      {sessionLoading ? (
        <div className="bg-white rounded-xl border border-[#E2E8F0] p-10 text-center text-[#A0A0B2] text-[13px]">
          Loading…
        </div>
      ) : step === 1 ? (
        /* ---------------- STEP 1: external reporting login ---------------- */
        <LoginCard
          teams={teamOptions}
          selectedTeam={selectedTeam}
          onTeamChange={setSelectedTeam}
          agentUsername={agentUsername}
          onAgentUsername={setAgentUsername}
          agentPassword={agentPassword}
          onAgentPassword={setAgentPassword}
          showPassword={showPassword}
          onShowPassword={() => setShowPassword((v) => !v)}
          submitting={submitting}
          error={formError}
          onLogin={handleLogin}
        />
      ) : (
        /* ---------------- STEP 2: today's report + filters ---------------- */
        <>
          {/* Filter card — exactly 2 rows (stacks on mobile): Period + Filters */}
          <div className="bg-white rounded-xl border border-[#E2E8F0] shadow-sm px-4 py-3 sm:px-5">
            {/* Row 1 — Period */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-bold text-[#9CA3AF] uppercase tracking-wider w-14 flex-shrink-0">Period</span>
              <div className="relative flex-1 min-w-[150px]">
                <CalendarClock className="w-3.5 h-3.5 text-[#A0A0B2] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <Input
                  type="datetime-local"
                  value={startDt}
                  onChange={(e) => { if (e.target.value) { setStartDt(e.target.value); void fetchReport({ start: e.target.value, end: endDt }, { transType: transTypeFilter, search }); } }}
                  className="text-[12.5px] pl-8 bg-white"
                />
              </div>
              <ArrowRight className="w-3.5 h-3.5 text-[#C4CBD8] flex-shrink-0" />
              <div className="relative flex-1 min-w-[150px]">
                <CalendarClock className="w-3.5 h-3.5 text-[#A0A0B2] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <Input
                  type="datetime-local"
                  value={endDt}
                  onChange={(e) => { if (e.target.value) { setEndDt(e.target.value); void fetchReport({ start: startDt, end: e.target.value }, { transType: transTypeFilter, search }); } }}
                  className="text-[12.5px] pl-8 bg-white"
                />
              </div>
              <div className="flex items-center gap-1 flex-shrink-0">
                <button
                  onClick={() => { setStartDt(`${TODAY}T00:00`); setEndDt(`${TODAY}T23:59`); void fetchReport({ start: `${TODAY}T00:00`, end: `${TODAY}T23:59` }, { transType: transTypeFilter, search }); }}
                  className={`px-2.5 py-1.5 rounded-md text-[11.5px] font-semibold transition-colors ${
                    isQuickRange(0)
                      ? "bg-[#1D4ED8]/10 text-[#1D4ED8]"
                      : "text-[#6B7280] hover:bg-[#F4F5F7]"
                  }`}
                >
                  Today
                </button>
                <button
                  onClick={() => { const y = shiftDate(TODAY, -1); setStartDt(`${y}T00:00`); setEndDt(`${y}T23:59`); void fetchReport({ start: `${y}T00:00`, end: `${y}T23:59` }, { transType: transTypeFilter, search }); }}
                  className={`px-2.5 py-1.5 rounded-md text-[11.5px] font-semibold transition-colors ${
                    isQuickRange(-1)
                      ? "bg-[#1D4ED8]/10 text-[#1D4ED8]"
                      : "text-[#6B7280] hover:bg-[#F4F5F7]"
                  }`}
                >
                  Yesterday
                </button>
              </div>
            </div>

            {/* Row 2 — Filters */}
            <div className="flex flex-wrap items-center gap-2 mt-2.5 pt-2.5 border-t border-[#F1F3F7]">
              <span className="text-[11px] font-bold text-[#9CA3AF] uppercase tracking-wider w-14 flex-shrink-0">Filter</span>
              <div className="relative flex-1 min-w-[180px] sm:min-w-[240px]">
                <Search className="w-4 h-4 text-[#A0A0B2] absolute left-2.5 top-1/2 -translate-y-1/2" />
                {reportLoading && (
                  <span className="absolute right-2.5 top-1/2 -translate-y-1/2">
                    <span className="block w-3.5 h-3.5 rounded-full border-2 border-[#E2E8F0] border-t-[#1D4ED8] animate-spin" />
                  </span>
                )}
                <Input
                  value={search}
                  onChange={(e) => onSearchInput(e.target.value)}
                  placeholder="Account username…"
                  className="pl-8 pr-8 text-[13px] bg-white"
                />
              </div>
              <select
                value={transTypeFilter}
                onChange={(e) => { const v = e.target.value as "all" | "D" | "W"; setTransTypeFilter(v); void fetchReport({ start: startDt, end: endDt }, { transType: v, search }); }}
                className="text-[12.5px] border border-[#E2E8F0] rounded-lg px-2.5 py-2 bg-white text-[#495057] flex-shrink-0"
              >
                <option value="all">All types</option>
                <option value="D">Deposits</option>
                <option value="W">Withdrawals</option>
              </select>
              <div className="ml-auto flex items-center gap-2.5 flex-shrink-0">
                <span className="text-[11.5px] text-[#9CA3AF]">
                  {report && report.report
                    ? `Last retrieval ${formatDateTime(report.fetchedAt)}`
                    : "No report loaded yet"}
                </span>
                {report?.report && (
                  <span className="text-[11.5px] text-[#6B7280]">
                    {report.report.rows.length} row{report.report.rows.length !== 1 ? "s" : ""}
                  </span>
                )}
                {reportLoading && (
                  <span className="text-[11.5px] text-[#A0A0B2]">Loading…</span>
                )}
                {(search || transTypeFilter !== "all" || sortKey) && (
                  <Button
                    variant="outline" size="sm" className="bg-white text-[#1D4ED8] border-[#BFDBFE] hover:bg-[#EFF6FF] px-2.5"
                    onClick={resetFilters}
                  >
                    Reset
                  </Button>
                )}
              </div>
            </div>
          </div>


          {reportError && (
            <div className="flex items-center gap-2 p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[13px] text-[#B91C1C]">
              <XCircle className="w-4 h-4" /> {reportError}
            </div>
          )}

          {/* Retrieving state */}
          {reportLoading && !report && (
            <div className="bg-white rounded-xl border border-[#E2E8F0] p-10 text-center text-[#A0A0B2] text-[13px]">
              Retrieving today&apos;s report…
            </div>
          )}

          {/* Report table + states */}
          {report?.report && (report.state === "VALID" || report.state === "VALID_ZERO") && (
            <ReportTable
              report={report}
              reportDateUsed={reportRangeUsed.start === reportRangeUsed.end ? reportRangeUsed.start : `${reportRangeUsed.start} → ${reportRangeUsed.end}`}
              columns={columns}
              pageRows={pageRows}
              page={safePage}
              pageSize={pageSize}
              pageCount={pageCount}
              setPage={setPage}
              onPageSize={(n) => { setPageSize(n); setPage(0); }}
              rowsFiltered={rowsFiltered}
              sortKey={sortKey}
              sortAsc={sortAsc}
              onSort={(k) => {
                if (sortKey === k) setSortAsc(!sortAsc);
                else { setSortKey(k); setSortAsc(true); }
                setPage(0);
              }}
              onExportCsv={exportCsv}
              onExportExcel={exportExcel}
            />
          )}

          {report?.report && report.state === "EMPTY" && (
            <div className="bg-white rounded-xl border border-[#E2E8F0] p-10 text-center">
              <History className="w-10 h-10 text-[#E2E8F0] mx-auto mb-3" />
              <p className="text-[14px] font-semibold text-[#495057]">Empty report</p>
              <p className="text-[12.5px] text-[#6B7280] mt-1">
                No activity was returned by the provider for {session?.agentUsername ?? "this agent"} on ${reportRangeUsed.start} → ${reportRangeUsed.end}.
              </p>
            </div>
          )}

          {report?.report && report.state === "INCOMPLETE" && (
            <div className="flex items-start gap-2.5 p-4 rounded-lg bg-[#FFF7ED] border border-[#FED7AA]">
              <AlertTriangle className="w-4 h-4 text-[#C2410C] flex-shrink-0 mt-0.5" />
              <p className="text-[12.5px] text-[#9A3412] leading-relaxed">
                The provider reported this daily report as <strong>incomplete</strong> (missing
                pages or unresolved totals). No values are invented; try Refresh, then contact
                the partner if it persists.
              </p>
            </div>
          )}

          {report?.report && report.state === "DISCREPANCY" && (
            <div className="flex items-start gap-2.5 p-4 rounded-lg bg-[#FEFCE8] border border-[#FDE68A]">
              <AlertTriangle className="w-4 h-4 text-[#A16207] flex-shrink-0 mt-0.5" />
              <p className="text-[12.5px] text-[#854D0E] leading-relaxed">{report.discrepancy}</p>
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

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
        className={`w-4 h-4 rounded-full flex items-center justify-center text-[10px] ${
          props.active ? "bg-[#1D4ED8] text-white" : props.done ? "bg-[#10B981] text-white" : "bg-[#C4CBD8] text-white"
        }`}
      >
        {props.done ? "✓" : props.n}
      </span>
      {props.label}
    </div>
  );
}

// ---------------------------------------------------------------------------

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
  const onEnter = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") p.onLogin();
  };
  return (
    <div className="max-w-xl bg-white rounded-xl border border-[#E2E8F0] shadow-sm p-6">
      <div className="flex items-center gap-2 mb-1">
        <KeyRound className="w-5 h-5 text-[#1D4ED8]" />
        <h2 className="text-[16px] font-semibold text-[#212529]">Step 1 — Login</h2>
      </div>
      <p className="text-[12.5px] text-[#6B7280] mb-5">
        Sign in with an external agent account to load its full SB24 report for today.
        These credentials are only for SB24 — they are not admin login details, they never
        create accounts here, and the password is never stored.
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
        <Input
          value={p.agentUsername}
          onChange={(e) => p.onAgentUsername(e.target.value)}
          onKeyDown={onEnter}
          autoComplete="off"
          className="text-[13px]"
        />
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
          >
            {p.showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        </div>
      </label>

      <Button
        onClick={p.onLogin}
        disabled={p.submitting}
        className="w-full bg-gradient-to-r from-[#1D4ED8] to-[#8B5CF6] text-white hover:opacity-90"
      >
        {p.submitting ? "Logging in…" : "Login & Get Today's Report"}
      </Button>

      {p.error && (
        <div className="mt-3 text-[12.5px] text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-3 py-2">
          {p.error}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

function ReportTable(props: {
  report: DailyReportResponse;
  reportDateUsed: string;
  columns: string[];
  pageRows: { id?: string; values: Record<string, string | number | null> }[];
  page: number;
  pageSize: number;
  pageCount: number;
  setPage: (p: number) => void;
  onPageSize: (n: number) => void;
  rowsFiltered: { id?: string; values: Record<string, string | number | null> }[];
  sortKey: string | null;
  sortAsc: boolean;
  onSort: (k: string) => void;
  onExportCsv: () => void;
  onExportExcel: () => void;
}) {
  const p = props;
  const fmtValue = (v: string | number | null | undefined) =>
    v == null || v === "" ? "—" : String(v);

  return (
    <div className="bg-white rounded-xl border border-[#E2E8F0] shadow-sm overflow-hidden">
      <div className="px-5 py-4 border-b border-[#E2E8F0] flex flex-wrap items-center gap-3">
        <div className="text-[13.5px] font-semibold text-[#212529]">
          {p.reportDateUsed}
        </div>
        <div className="ml-auto flex items-center gap-2">
          <select
            value={p.pageSize}
            onChange={(e) => p.onPageSize(Number(e.target.value))}
            className="text-[12.5px] border border-[#E2E8F0] rounded-lg px-2.5 py-1.5 bg-white text-[#495057]"
          >
            <option value={25}>25 rows</option>
            <option value={50}>50 rows</option>
            <option value={100}>100 rows</option>
            <option value={500}>500 rows</option>
          </select>
          <Button variant="outline" size="sm" className="bg-white" onClick={p.onExportCsv}>
            <Download className="w-4 h-4 mr-1.5" /> CSV
          </Button>
          <Button variant="outline" size="sm" className="bg-white" onClick={p.onExportExcel}>
            <Download className="w-4 h-4 mr-1.5" /> Excel
          </Button>
        </div>
      </div>

      {p.rowsFiltered.length === 0 ? (
        <div className="py-12 text-center text-[#A0A0B2] text-[13px]">No rows match the filter</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead>
              <tr className="bg-[#F8FAFC] text-left">
                <th className="px-4 py-3 font-semibold text-[#495057] whitespace-nowrap">#</th>
                {p.columns.map((c) => (
                  <th
                    key={c}
                    onClick={() => p.onSort(c)}
                    className="px-3 py-3 font-semibold text-[#495057] whitespace-nowrap cursor-pointer select-none hover:text-[#1D4ED8]"
                  >
                    {c.replace(/_/g, " ")}
                    {p.sortKey === c && (p.sortAsc ? " ▲" : " ▼")}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {p.pageRows.map((row, i) => (
                <tr key={row.id ?? i} className="border-t border-[#F1F3F7] hover:bg-[#FAFBFE]">
                  <td className="px-4 py-2.5 text-[#B0B4C4]">{p.page * p.pageSize + i + 1}</td>
                  {p.columns.map((c) => (
                    <td key={c} className="px-3 py-2.5 text-[#495057] whitespace-nowrap">
                      {fmtValue(row.values[c])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {p.pageCount > 1 && (
        <div className="px-4 py-3 border-t border-[#E2E8F0] flex items-center justify-between text-[12.5px] text-[#6B7280]">
          <span>
            Showing {p.page * p.pageSize + 1}–{Math.min((p.page + 1) * p.pageSize, p.rowsFiltered.length)} of {p.rowsFiltered.length}
          </span>
          <div className="flex items-center gap-1">
            <Button variant="outline" size="sm" className="bg-white px-2" disabled={p.page === 0} onClick={() => p.setPage(p.page - 1)}>
              <ArrowLeft className="w-4 h-4" />
            </Button>
            <span className="px-2">{p.page + 1} / {p.pageCount}</span>
            <Button variant="outline" size="sm" className="bg-white px-2" disabled={p.page >= p.pageCount - 1} onClick={() => p.setPage(p.page + 1)}>
              <ArrowRight className="w-4 h-4" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

export default Sb24DailyReportsPage;
