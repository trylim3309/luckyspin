"use client";

// SB24 → Daily Reports. Two-step flow:
//   1. Login with the external agent account (never persisted, admin-session
//      independent).
//   2. The Excel-style daily ledger របាយការណ៍ចំណូលប្រចាំថ្ងៃ — DETAIL BY TIME,
//      one row per transaction (not summarized per account), ដាក់លុយ / ដកលុយ /
//      ចំណេញ ខាត in USD and KHR, Promotion column,
//      sticky two-level header + sticky total row covering the whole filtered
//      report. Net = deposit − withdrawal per currency (cash flow, NOT profit).
// Financial engine is server-side (ledger-service, integer-precision buckets);
// the provider's explicit exchange rate is the only USD derivation used.
// Provider fields absent from the verified API (Promotion, Bank IN, Game Type
// beyond channel hints) render blank — never invented.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  CalendarClock, RefreshCw, Eye, EyeOff, LogOut,
  ArrowLeftRight, ArrowRight, Search, KeyRound, User, CheckCircle2, XCircle,
  AlertTriangle, History, Printer, FileSpreadsheet,
} from "lucide-react";
import { AgentSessionInfo, formatDateTime, providerToday, shiftDate } from "./shared";
import { Sb24VerificationSection, VerificationExport } from "./Sb24Verification";
import { buildDailyWorkbook } from "@/lib/sb24/sheet-builder";
import { WATER_TX_ID } from "@/lib/sb24/ledger-service";
const WATER_FILL = "#FFF2CC"; // light yellow — manual លុយទឹក row

// ---------------------------------------------------------------- types

interface LedgerRowData {
  txId: string | null; // provider transaction id (key for manual Promotion entries)
  account: string;
  name: string | null;
  /** Team's collection bank: ABA (KING88) / ACLEDA (SKY24, B88). */
  bankIn: string;
  firstTime: string | null;
  lastTime: string | null;
  deposit: { USD: number | null; KHR: number | null };
  withdraw: { USD: number | null; KHR: number | null };
  net: { USD: number | null; KHR: number | null };
  promotion: number | null; // manual KHR entry (លុយថែម)
  txCount: number;
  channels: string[];
}

export interface LedgerResponse {
  title: string;
  state: "VALID" | "EMPTY" | "INCOMPLETE" | "DISCREPANCY";
  discrepancy?: string;
  team: string;
  agentUsername: string;
  rangeUsed: { start: string; end: string; startTime: string | null; endTime: string | null };
  currency: string;
  fxRateUsed: { from: string; to: string; rate: number } | null;
  rows: LedgerRowData[];
  totals: LedgerRowData;
  complete: boolean;
  providerTotals: { deposit: number | null; withdraw: number | null } | null;
  balanceBook: { opening: { USD: number | null; KHR: number | null }; closing: { USD: number | null; KHR: number | null } } | null;
  fetchedAt: string;
}

const TODAY = providerToday();

// formatting: USD 2dp; KHR thousands separators + ៛; negative red handled by CSS
function fmtUsd(v: number | null | undefined): string {
  if (v == null) return "";
  return v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function fmtKhr(v: number | null | undefined): string {
  if (v == null) return "";
  return `${Math.round(v).toLocaleString("en-US")}៛`;
}
/** Provider timestamps are UTC → display Cambodia time (+7). */
function fmtKhmerTime(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const p = new Date(d.getTime() + 7 * 3600_000);
  let h = p.getUTCHours();
  const ampm = h >= 12 ? "PM" : "AM";
  h = h % 12 || 12;
  return `${String(h).padStart(2, "0")}:${String(p.getUTCMinutes()).padStart(2, "0")}:${String(p.getUTCSeconds()).padStart(2, "0")} ${ampm}`;
}

// 12-hour AM/PM datetime composite (guaranteed AM/PM display regardless of
// browser locale): date picker + hour + minute + AM/PM selects, composing the
// same "YYYY-MM-DDTHH:mm" value the report API already consumes.
function DateTime12(props: { value: string; onChange: (v: string) => void; className?: string }) {
  const { className } = props;
  const [date, time] = props.value.split("T");
  const hh24 = Math.min(23, Math.max(0, parseInt((time ?? "00").slice(0, 2), 10) || 0));
  const mm = (time ?? "00").slice(3, 5);
  const isPm = hh24 >= 12;
  const h12 = hh24 % 12 || 12;
  const selectCls = "text-[12.5px] border border-[#E2E8F0] rounded-lg px-1.5 py-2 bg-white text-[#495057]";
  const onPart = (h: number, pm: boolean, minute: string) => {
    const new24 = (h === 12 ? 0 : h) + (pm ? 12 : 0);
    props.onChange(`${date || TODAY}T${String(new24).padStart(2, "0")}:${minute}`);
  };
  return (
    <div className={className ?? "flex items-center gap-1"}>
      <div className="relative">
        <CalendarClock className="w-3.5 h-3.5 text-[#A0A0B2] absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
        <Input type="date" value={date ?? ""} onChange={(e) => e.target.value && onPart(h12, isPm, mm)} className="text-[12.5px] pl-7 bg-white w-[132px]" />
      </div>
      <select value={h12} onChange={(e) => onPart(Number(e.target.value), isPm, mm)} className={selectCls + " w-[64px]"} aria-label="hour (12h)">
        {Array.from({ length: 12 }, (_, i) => (i === 0 ? 12 : i)).map((h) => (
          <option key={h} value={h}>{String(h).padStart(2, "0")}</option>
        ))}
      </select>
      <span className="text-[#C4CBD8]">:</span>
      <select value={mm} onChange={(e) => onPart(h12, isPm, e.target.value)} className={selectCls + " w-[66px]"} aria-label="minute">
        {Array.from({ length: 60 }, (_, i) => String(i).padStart(2, "0")).map((m) => (
          <option key={m} value={m}>{m}</option>
        ))}
      </select>
      <select value={isPm ? "PM" : "AM"} onChange={(e) => onPart(h12, e.target.value === "PM", mm)} className={selectCls + " w-[72px] font-semibold"} aria-label="AM/PM">
        <option value="AM">AM</option>
        <option value="PM">PM</option>
      </select>
    </div>
  );
}

export function Sb24DailyReportsPage() {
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

  // period (datetime-local); defaults to the whole provider business day
  const [startDt, setStartDt] = useState(`${TODAY}T00:00`);
  const [endDt, setEndDt] = useState(`${TODAY}T23:59`);

  // step-2 filters
  const [search, setSearch] = useState("");
  const [gameType, setGameType] = useState("ALL");
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortAsc, setSortAsc] = useState(true);

  // report
  const [report, setReport] = useState<LedgerResponse | null>(null);
  const [reportLoading, setReportLoading] = useState(false);
  const [reportError, setReportError] = useState("");

  const submittedRef = useRef(false);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const verificationSnapRef = useRef<VerificationExport | null>(null);
  const verificationExpose = useCallback((snap: VerificationExport) => {
    verificationSnapRef.current = snap;
  }, []);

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

  // ---------------------------------------------------------------- fetch

  const fetchReport = useCallback(async (range: { start: string; end: string }, opts?: { search?: string }) => {
    setReportLoading(true);
    setReportError("");
    const params = new URLSearchParams({
      start: range.start.split("T")[0],
      end: range.end.split("T")[0],
      start_time: range.start.split("T")[1] ?? "",
      end_time: range.end.split("T")[1] ?? "",
    });
    if (opts?.search && opts.search.trim()) params.set("search", opts.search.trim());
    try {
      const res = await fetch(`/api/admin/sb24/reports/ledger?${params.toString()}`, { credentials: "include" });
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

  const currentRange = useCallback(() => ({ start: startDt, end: endDt }), [startDt, endDt]);

  useEffect(() => {
    (async () => {
      const t = await loadTeams();
      const sess = await restoreSession();
      if (t.length === 1) setSelectedTeam(t[0].team);
      if (sess) await fetchReport({ start: `${providerToday()}T00:00`, end: `${providerToday()}T23:59` });
    })();
  }, [loadTeams, restoreSession, fetchReport]);

  // ---------------------------------------------------------------- login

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
      setGameType("ALL");
      setSortKey(null);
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

  // ---------------------------------------------------------------- session ops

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
    setGameType("ALL");
    await disconnect();
    setAgentUsername("");
    setAgentPassword("");
  };

  const resetFilters = () => {
    setSearch("");
    setGameType("ALL");
    setSortKey(null);
    setSortAsc(true);
    void fetchReport(currentRange(), { search: "" });
  };

  const debounceSearch = (v: string) => {
    setSearch(v);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => {
      void fetchReport(currentRange(), { search: v });
    }, 550);
  };

  // ---------------------------------------------------------------- derived view

  const gameTypeOptions = useMemo(() => {
    // Only populated from game/channel values the provider actually sends.
    const set = new Set<string>();
    for (const r of report?.rows ?? []) for (const c of r.channels) set.add(c);
    return [...set].map((c) => ({ key: `channel:${c}`, label: `Channel ${c}` }));
  }, [report]);

  const rowsFiltered = useMemo(() => {
    let r = report?.rows ?? [];
    if (gameType !== "ALL") {
      const cid = gameType.replace("channel:", "");
      r = r.filter((row: { channels: string[] }) => row.channels.includes(cid));
    }
    if (sortKey) {
      const accessor = (row: LedgerRowData): string | number | null => {
        switch (sortKey) {
          case "account": return row.account;
          case "name": return row.name ?? "";
          case "time": return row.firstTime ?? "";
          default: {
            const [group, currency] = sortKey.split(":");
            const cell = (row as unknown as Record<string, { USD: number | null; KHR: number | null }>)[group];
            return cell ? cell[currency === "USD" ? "USD" : "KHR"] ?? 0 : 0;
          }
        }
      };
      r = [...r].sort((a, b) => {
        const va = accessor(a), vb = accessor(b);
        if (typeof va === "number" && typeof vb === "number") return sortAsc ? va - vb : vb - va;
        return sortAsc
          ? String(va ?? "").localeCompare(String(vb ?? ""))
          : String(vb ?? "").localeCompare(String(va ?? ""));
      });
    }
    return r;
  }, [report, gameType, sortKey, sortAsc]);

  /** Totals cover the WHOLE filtered report (all rows, not a page). */
  const viewTotals = useMemo(() => {
    const t = {
      deposit: { USD: 0, KHR: 0 }, withdraw: { USD: 0, KHR: 0 }, net: { USD: 0, KHR: 0 }, promotion: 0,
    };
    for (const r of rowsFiltered) {
      t.deposit.USD += r.deposit.USD ?? 0;
      t.deposit.KHR += r.deposit.KHR ?? 0;
      t.withdraw.USD += r.withdraw.USD ?? 0;
      t.withdraw.KHR += r.withdraw.KHR ?? 0;
      t.net.USD += r.net.USD ?? 0;
      t.net.KHR += r.net.KHR ?? 0;
      t.promotion += r.promotion ?? 0;
    }
    return t;
  }, [rowsFiltered]);

  const hasFilters = !!(search.trim() || gameType !== "ALL" || sortKey);

  // ---------------------------------------------------------------- export / print

  /** Manual Promotion (លុយថែម) KHR entry: updates the report state immediately
   * (totals follow), debounced save per row via /ledger/promotion. */
  const promotionTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const handlePromotionChange = useCallback((row: LedgerRowData, khr: number | null) => {
    setReport((prev) => prev
      ? { ...prev, rows: prev.rows.map((r) => (r.txId && r.txId === row.txId ? { ...r, promotion: khr } : r)) }
      : prev);
    const setErr = (m: string) => setReportError(m);
    if (!row.txId) { setErr("Provider row has no transaction id — promotion cannot be saved"); return; }
    const txId = row.txId;
    const timers = promotionTimers.current;
    const pending = timers.get(txId);
    if (pending) clearTimeout(pending);
    timers.set(txId, setTimeout(() => {
      timers.delete(txId);
      void (async () => {
        try {
          const res = await fetch("/api/admin/sb24/reports/ledger/promotion", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "include",
            body: JSON.stringify({ txId, account: row.account, khr }),
          });
          if (!res.ok) {
            const d = await res.json().catch(() => ({}));
            setErr(d?.error || "Failed to save promotion");
            return;
          }
          setErr("");
        } catch {
          setErr("Failed to save promotion");
        }
      })();
    }, 700));
  }, []);

  const exportExcel = async () => {
    if (!report) return;
    exportXls(report, rowsFiltered, rangeDescription(report), verificationSnapRef.current, viewTotals, hasFilters);
  };

  const printReport = () => {
    if (!report) return;
    const w = window.open("", "_blank", "width=1200,height=800");
    if (!w) return;
    w.document.write(printHtml(report, rowsFiltered, rangeDescription(report), verificationSnapRef.current, viewTotals, hasFilters));
    w.document.close();
    w.focus();
    setTimeout(() => w.print(), 400);
  };

  // ---------------------------------------------------------------- render

  const step = !session ? 1 : 2;
  const rangeLabel = report ? rangeDescription(report) : rangeDescriptionLocal();

  function rangeDescriptionLocal(): string {
    return `${startDt.replace("T", " ")} → ${endDt.replace("T", " ")}`;
  }

  return (
    <div className="space-y-4">
      {/* Header — title + account chip + actions on one row */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-[#1D4ED8] to-[#8B5CF6] flex items-center justify-center shadow-[0_6px_16px_rgba(29,78,216,0.28)]">
          <CalendarClock className="w-5 h-5 text-white" />
        </div>
        <h1 className="text-[22px] font-bold text-[#212529]">Daily Reports</h1>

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
            <Button variant="outline" size="sm" className="bg-white" onClick={() => fetchReport(currentRange(), { search })} disabled={reportLoading}>
              <RefreshCw className={`w-4 h-4 mr-1.5 ${reportLoading ? "animate-spin" : ""}`} />
              Refresh
            </Button>
            <Button variant="outline" size="sm" className="bg-white" onClick={switchAgent}>
              <ArrowLeftRight className="w-4 h-4 mr-1.5" />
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
            <StepBadge n={2} label="Today&apos;s Report" active={false} done={false} />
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
          onAgentPassword={setAgentPassword}
          showPassword={showPassword}
          onShowPassword={() => setShowPassword((v) => !v)}
          submitting={submitting}
          error={formError}
          onLogin={handleLogin}
        />
      ) : (
        <>
          {/* Controls */}
          <div className="bg-white rounded-xl border border-[#E2E8F0] shadow-sm px-4 py-3 sm:px-5">
            {/* Row 1 — period + report action */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-bold text-[#9CA3AF] uppercase tracking-wider w-14 flex-shrink-0">Period</span>
              <DateTime12 value={startDt} onChange={setStartDt} />
              <span className="text-[#C4CBD8] flex-shrink-0">→</span>
              <DateTime12 value={endDt} onChange={setEndDt} />
              <button onClick={() => { setStartDt(`${TODAY}T00:00`); setEndDt(`${TODAY}T23:59`); }} className={`px-2.5 py-1.5 rounded-md text-[11.5px] font-semibold ${isQuickRange(0) ? "bg-[#1D4ED8]/10 text-[#1D4ED8]" : "text-[#6B7280] hover:bg-[#F4F5F7]"}`}>
                Today
              </button>
              <button onClick={() => { const y = shiftDate(TODAY, -1); setStartDt(`${y}T00:00`); setEndDt(`${y}T23:59`); }} className={`px-2.5 py-1.5 rounded-md text-[11.5px] font-semibold ${isQuickRange(-1) ? "bg-[#1D4ED8]/10 text-[#1D4ED8]" : "text-[#6B7280] hover:bg-[#F4F5F7]"}`}>
                Yesterday
              </button>
              <Button size="sm" onClick={() => void fetchReport(currentRange(), { search })} disabled={reportLoading} className="bg-gradient-to-r from-[#1D4ED8] to-[#8B5CF6] text-white hover:opacity-90 ml-1">
                {reportLoading ? "Loading…" : "Get Report"}
              </Button>
            </div>
            {/* Row 2 — filters + actions (agent shown in the header chip above) */}
            <div className="flex flex-wrap items-center gap-2 mt-2.5 pt-2.5 border-t border-[#F1F3F7]">
              <div className="relative flex-1 min-w-[160px] sm:min-w-[220px]">
                <Search className="w-4 h-4 text-[#A0A0B2] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <Input value={search} onChange={(e) => debounceSearch(e.target.value)} placeholder="Search customer name or Account ID…" className="pl-8 text-[13px] bg-white" />
              </div>
              <select
                value={gameType}
                onChange={(e) => setGameType(e.target.value)}
                className="text-[12.5px] border border-[#E2E8F0] rounded-lg px-2.5 py-2 bg-white text-[#495057] flex-shrink-0"
                title={gameTypeOptions.length === 0 ? "The provider does not send game-type values on transactions" : "Game type"}
              >
                <option value="ALL">All game types</option>
                {gameTypeOptions.map((g) => (<option key={g.key} value={g.key}>{g.label}</option>))}
              </select>
              {hasFilters && (
                <Button variant="outline" size="sm" className="bg-white text-[#1D4ED8] border-[#BFDBFE] hover:bg-[#EFF6FF] flex-shrink-0" onClick={resetFilters}>
                  Reset
                </Button>
              )}
              <div className="ml-auto flex items-center gap-2 flex-shrink-0">
                <span className="text-[11.5px] text-[#9CA3AF] hidden sm:inline">
                  {report ? `Last retrieval ${formatDateTime(report.fetchedAt)}` : "No report loaded yet"}
                </span>
                <Button variant="outline" size="sm" className="bg-white flex-shrink-0" onClick={printReport} disabled={!report || report.rows.length === 0} title="Print (landscape)">
                  <Printer className="w-4 h-4 mr-1.5" /> Print
                </Button>
                <Button variant="outline" size="sm" className="bg-white flex-shrink-0" onClick={exportExcel} disabled={!report || report.rows.length === 0}>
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

          {report?.state === "INCOMPLETE" && (
            <div className="flex items-start gap-2.5 p-4 rounded-lg bg-[#FFF7ED] border border-[#FED7AA]">
              <AlertTriangle className="w-4 h-4 text-[#C2410C] flex-shrink-0 mt-0.5" />
              <p className="text-[12.5px] text-[#9A3412] leading-relaxed">
                The provider reported incomplete data (missing pages). All loaded values are shown
                exactly as received; nothing is padded. Try Refresh or Get Report.
              </p>
            </div>
          )}

          {report && report.state !== "EMPTY" && rowsFiltered.length > 0 && (
            <LedgerTable
              footer={
                <div className="p-2.5 border-t" style={{ borderColor: "#E1E4EA" }}>
                  <Sb24VerificationSection report={report} onExpose={verificationExpose} />
                </div>
              }
              report={report}
              rows={rowsFiltered}
              totals={viewTotals}
              onPromotionChange={handlePromotionChange}
              rangeLabel={rangeLabel || rangeDescriptionLocal()}
              sortKey={sortKey}
              sortAsc={sortAsc}
              onSort={(k) => { if (sortKey === k) setSortAsc(!sortAsc); else { setSortKey(k); setSortAsc(true); } }}
              hasFilters={hasFilters}
            />
          )}

          {report && report.state === "EMPTY" && (
            <div className="bg-white rounded-xl border border-[#E2E8F0] p-10 text-center">
              <History className="w-10 h-10 text-[#E2E8F0] mx-auto mb-3" />
              <p className="text-[14px] font-semibold text-[#495057]">No transactions found</p>
              <p className="text-[12.5px] text-[#6B7280] mt-1">
                The provider returned no transactions for {session?.agentUsername ?? "this agent"} in the selected period.
              </p>
            </div>
          )}

          {report && report.rows.length > 0 && rowsFiltered.length === 0 && (
            <div className="bg-white rounded-xl border border-[#E2E8F0] p-10 text-center text-[13px] text-[#A0A0B2]">
              No rows match the filters
            </div>
          )}
        </>
      )}
    </div>
  );

  function isQuickRange(daysAgo: number): boolean {
    const d = shiftDate(TODAY, daysAgo);
    return startDt === `${d}T00:00` && endDt === `${d}T23:59`;
  }

  function rangeDescription(r: LedgerResponse): string {
    const { start, end, startTime, endTime } = r.rangeUsed;
    const s = startTime ? `${start} ${startTime}` : start;
    const e = endTime ? `${end} ${endTime}` : end;
    return s === e ? s : `${s} → ${e}`;
  }
}

// ============================================================================
// Excel-style ledger table (two-level sticky header, sticky total row)
// ============================================================================

// group colors per the reference layout
const DEP_BG = "#548235"; // green deposit group
const WD_BG = "#C00000";  // red withdrawal group
const NET_BG = "#2876B5"; // blue net group
const BASE_BG = "#C6E0B4"; // light green general headers
const DEP_SUB = "#A9D08E";
const WD_SUB = "#F4B6B6";
const NET_SUB = "#BDD7EE";
const BORDER = "#9DA6B5";
const GRID = "#D9D9D9";

/** The manual លុយទឹក (water money) row — rendered with a light-yellow fill. */
const isWaterRow = (r: LedgerRowData): boolean => r.txId === WATER_TX_ID;

function cellCls(v: number | null | undefined): string {
  if (v == null) return "";
  return v < 0 ? "text-[#C00000]" : "text-[#1A1D27]";
}

function PromotionCell(props: {
  value: number | null; // KHR whole riel
  disabled: boolean;
  disabledTitle?: string;
  onChange: (khr: number | null) => void;
}) {
  const focusedRef = useRef(false);
  const [text, setText] = useState(props.value == null ? "" : String(props.value));
  useEffect(() => {
    if (focusedRef.current) return;
    setText(props.value == null ? "" : String(props.value));
  }, [props.value]);
  const parse = (t: string): number | null => {
    const v = t.trim();
    if (v === "") return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };
  const inputCls = "w-full bg-transparent text-right text-[11px] tabular-nums outline-none rounded-sm border border-transparent focus:border-[#1D4ED8] focus:bg-white px-1 disabled:text-[#C4CBD8]";
  if (props.disabled) {
    return <div className="text-right text-[11px] tabular-nums px-1" title={props.disabledTitle}>{props.value == null ? "" : fmtKhr(props.value)}</div>;
  }
  return (
    <input
      type="number" step="1" min="0" inputMode="numeric" placeholder="៛"
      value={text}
      onFocus={() => { focusedRef.current = true; }}
      onBlur={() => { focusedRef.current = false; }}
      onChange={(e) => { setText(e.target.value); props.onChange(parse(e.target.value)); }}
      className={inputCls}
    />
  );
}

function LedgerTable(props: {
  footer?: React.ReactNode;
  report: LedgerResponse;
  rows: LedgerRowData[];
  totals: { deposit: { USD: number; KHR: number }; withdraw: { USD: number; KHR: number }; net: { USD: number; KHR: number }; promotion: number };
  onPromotionChange: (row: LedgerRowData, khr: number | null) => void;
  rangeLabel: string;
  sortKey: string | null;
  sortAsc: boolean;
  onSort: (k: string) => void;
  hasFilters: boolean;
}) {
  const p = props;
  // Pinned-header offset relative to the scroll box: while the page scrolls
  // and the box top rises toward the fixed admin layout header (60px), the
  // two header rows pin just below it instead of sliding underneath.
  const boxRef = useRef<HTMLDivElement | null>(null);
  const groupRowRef = useRef<HTMLTableRowElement | null>(null);
  const tableRef = useRef<HTMLTableElement | null>(null);
  const [stickyTop, setStickyTop] = useState(0);
  const [headH, setHeadH] = useState(30);
  const [footerMinW, setFooterMinW] = useState(1320);
  const headHRef = useRef(30);
  useEffect(() => {
    // The verification footer must span the table's REAL width: column content
    // (long numbers) can push columns past their minWidth, and a footer that
    // lags behind leaves an empty gap at the right edge when the table scrolls.
    const syncFooter = () => {
      const t = tableRef.current;
      if (t) setFooterMinW(Math.max(1320, Math.ceil(t.getBoundingClientRect().width)));
    };
    syncFooter();
    const t = tableRef.current;
    const ro = typeof ResizeObserver !== "undefined" && t ? new ResizeObserver(syncFooter) : null;
    if (t && ro) ro.observe(t);
    window.addEventListener("resize", syncFooter);
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", syncFooter);
    };
  }, [p.rows]);
  useEffect(() => {
    const update = () => {
      const el = boxRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const adminHeader = 60;
      setStickyTop(Math.min(Math.max(0, adminHeader - rect.top), Math.max(0, rect.height - 64)));
      const h = groupRowRef.current?.getBoundingClientRect().height;
      if (h && Math.abs(h - headHRef.current) > 0.5) {
        headHRef.current = h;
        setHeadH(h);
      }
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  const subTH = (bg: string, label: string, group: string, cur: "USD" | "KHR") => (
    <th
      onClick={() => p.onSort(`${group}:${cur}`)}
      className={`cursor-pointer select-none ${p.sortKey === `${group}:${cur}` ? "underline" : ""}`}
      style={{ background: bg, border: `1px solid ${BORDER}`, padding: "3px 8px", color: "#1A1D27", minWidth: 90 }}
    >
      {label}
    </th>
  );

  const headVarStyle = { [`--sb24-head-top`]: `${stickyTop}px` } as React.CSSProperties;
  return (
    <div
      ref={boxRef}
      className="sb24-ledger-box bg-white border overflow-x-auto"
      style={{
        ...headVarStyle,
        borderColor: BORDER,
        borderRadius: 6,
        // The table region pins under the fixed admin layout header (60px)
        // as the page scrolls; the two-level header pins via the dynamic
        // offset and the Total row stays pinned at the bottom.
        position: "sticky",
        top: 60,
        height: "calc(100vh - 92px)",
      }}
    >
      <table ref={tableRef} className="w-full text-[12px] ledger-table" style={{ borderCollapse: "collapse", minWidth: 1320 }}>
        <thead>
          {/* Title row */}
          <tr>
            <th colSpan={7} className="text-left" style={{ padding: "6px 10px", fontSize: 15, fontWeight: 700, borderBottom: `1px solid ${BORDER}` }}>
              {p.report.title}
            </th>
            <th colSpan={7} className="text-right" style={{ padding: "6px 10px", fontSize: 13, fontWeight: 700, borderBottom: `1px solid ${BORDER}` }}>
              {p.rangeLabel}
            </th>
          </tr>
          {/* Group header row */}
          <tr ref={groupRowRef} style={{ position: "sticky", top: "var(--sb24-head-top, 0px)", zIndex: 30 }}>
            {([
              ["NO.", 52, "num"], ["TIME", 104, "time"], ["Name", 170, "name"], ["Account ID", 140, "account"], ["Bank IN", 86, "num"], ["Game Type", 100, "num"],
            ] as [string, number, string][]).map(([label, width, sortKey]) => (
              <th
                key={label}
                onClick={() => sortKey !== "num" && p.onSort(sortKey)}
                rowSpan={2}
                className={sortKey === "num" ? "" : "cursor-pointer select-none"}
                style={{ background: BASE_BG, border: `1px solid ${BORDER}`, padding: "4px 8px", fontWeight: 700, color: "#1A1D27", minWidth: width }}
              >
                {label}
              </th>
            ))}
            <th colSpan={2} style={{ background: DEP_BG, border: `1px solid ${BORDER}`, padding: "4px", color: "#fff", fontWeight: 700 }}>ដាក់លុយ</th>
            <th colSpan={2} style={{ background: WD_BG, border: `1px solid ${BORDER}`, padding: "4px", color: "#fff", fontWeight: 700 }}>ដកលុយ</th>
            <th colSpan={2} style={{ background: NET_BG, border: `1px solid ${BORDER}`, padding: "4px", color: "#fff", fontWeight: 700 }}>ចំណេញ ខាត</th>
            <th rowSpan={2} style={{ background: BASE_BG, border: `1px solid ${BORDER}`, padding: "4px 8px", fontWeight: 700, color: "#1A1D27", minWidth: 120 }}>
              Promotion / លុយថែម
            </th>
          </tr>
          {/* Currency sub-header row (sticky beneath the group row) */}
          <tr style={{ position: "sticky", top: `calc(var(--sb24-head-top, 0px) + ${headH}px)`, zIndex: 29 }}>
            {subTH(DEP_SUB, "USD", "deposit", "USD")}
            {subTH(DEP_SUB, "KHR", "deposit", "KHR")}
            {subTH(WD_SUB, "USD", "withdraw", "USD")}
            {subTH(WD_SUB, "KHR", "withdraw", "KHR")}
            {subTH(NET_SUB, "USD", "net", "USD")}
            {subTH(NET_SUB, "KHR", "net", "KHR")}
          </tr>
        </thead>
        <tbody>
          {p.rows.map((r, i) => (
            <tr key={`${r.account}-${i}`} className="hover:bg-[#F2F7EC]">
              <td className="text-center" style={{ border: `1px solid ${GRID}`, padding: "2px 6px", background: isWaterRow(r) ? WATER_FILL : undefined }}>{i + 1}</td>
              <td className="text-center tabular-nums" style={{ border: `1px solid ${GRID}`, padding: "2px 6px", background: isWaterRow(r) ? WATER_FILL : undefined }}>{fmtKhmerTime(r.firstTime)}</td>
              <td style={{ border: `1px solid ${GRID}`, padding: "2px 6px", maxWidth: 170, background: isWaterRow(r) ? WATER_FILL : undefined }} className="font-bold text-[#17212B]"><span className="block truncate" title={r.name || undefined}>{r.name || ""}</span></td>
              <td className="font-semibold" style={{ border: `1px solid ${GRID}`, padding: "2px 6px", background: isWaterRow(r) ? WATER_FILL : undefined }}>{r.account}</td>
              <td className="text-center font-semibold text-[#495057]" style={{ border: `1px solid ${GRID}`, padding: "2px 6px", background: isWaterRow(r) ? WATER_FILL : undefined }}>{r.bankIn}</td>
              <td className="text-center" style={{ border: `1px solid ${GRID}`, padding: "2px 6px", background: isWaterRow(r) ? WATER_FILL : undefined }}>{r.channels.length > 0 ? r.channels.join(", ") : ""}</td>
              <td className={`text-right tabular-nums ${cellCls(r.deposit.USD)}`} style={{ border: `1px solid ${GRID}`, padding: "2px 6px", background: isWaterRow(r) ? WATER_FILL : undefined }}>{fmtUsd(r.deposit.USD)}</td>
              <td className={`text-right tabular-nums ${cellCls(r.deposit.KHR)}`} style={{ border: `1px solid ${GRID}`, padding: "2px 6px", background: isWaterRow(r) ? WATER_FILL : undefined }}>{fmtKhr(r.deposit.KHR)}</td>
              <td className={`text-right tabular-nums ${cellCls(r.withdraw.USD)}`} style={{ border: `1px solid ${GRID}`, padding: "2px 6px", background: isWaterRow(r) ? WATER_FILL : undefined }}>{fmtUsd(r.withdraw.USD)}</td>
              <td className={`text-right tabular-nums ${cellCls(r.withdraw.KHR)}`} style={{ border: `1px solid ${GRID}`, padding: "2px 6px", background: isWaterRow(r) ? WATER_FILL : undefined }}>{fmtKhr(r.withdraw.KHR)}</td>
              <td className={`text-right tabular-nums ${cellCls(r.net.USD)}`} style={{ border: `1px solid ${GRID}`, padding: "2px 6px", background: isWaterRow(r) ? WATER_FILL : undefined }}>{fmtUsd(r.net.USD)}</td>
              <td className={`text-right tabular-nums ${cellCls(r.net.KHR)}`} style={{ border: `1px solid ${GRID}`, padding: "2px 6px", background: isWaterRow(r) ? WATER_FILL : undefined }}>{fmtKhr(r.net.KHR)}</td>
              <td className="text-right" style={{ border: `1px solid ${GRID}`, padding: "2px 4px", background: isWaterRow(r) ? WATER_FILL : undefined }}>
                <PromotionCell
                  value={r.promotion}
                  disabled={!r.txId}
                  disabledTitle="Provider row has no transaction id — cannot save a promotion"
                  onChange={(khr) => p.onPromotionChange(r, khr)}
                />
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr style={{ position: "sticky", bottom: 0, zIndex: 30, background: "#F1F3F7" }}>
            <td colSpan={6} className="text-right font-bold" style={{ border: `1px solid ${BORDER}`, padding: "3px 8px", background: BASE_BG }}>
              Total{p.hasFilters ? " (filtered)" : ""}
            </td>
            <td className={`text-right tabular-nums font-semibold ${cellCls(p.totals.deposit.USD)}`} style={{ border: `1px solid ${BORDER}`, padding: "3px 6px", background: DEP_SUB }}>{fmtUsd(p.totals.deposit.USD)}</td>
            <td className={`text-right tabular-nums font-semibold ${cellCls(p.totals.deposit.KHR)}`} style={{ border: `1px solid ${BORDER}`, padding: "3px 6px", background: DEP_SUB }}>{fmtKhr(p.totals.deposit.KHR)}</td>
            <td className={`text-right tabular-nums font-semibold ${cellCls(p.totals.withdraw.USD)}`} style={{ border: `1px solid ${BORDER}`, padding: "3px 6px", background: WD_SUB }}>{fmtUsd(p.totals.withdraw.USD)}</td>
            <td className={`text-right tabular-nums font-semibold ${cellCls(p.totals.withdraw.KHR)}`} style={{ border: `1px solid ${BORDER}`, padding: "3px 6px", background: WD_SUB }}>{fmtKhr(p.totals.withdraw.KHR)}</td>
            <td className={`text-right tabular-nums font-semibold ${cellCls(p.totals.net.USD)}`} style={{ border: `1px solid ${BORDER}`, padding: "3px 6px", background: NET_SUB }}>{fmtUsd(p.totals.net.USD)}</td>
            <td className={`text-right tabular-nums font-semibold ${cellCls(p.totals.net.KHR)}`} style={{ border: `1px solid ${BORDER}`, padding: "3px 6px", background: NET_SUB }}>{fmtKhr(p.totals.net.KHR)}</td>
            <td className="text-right text-[11px] tabular-nums font-semibold" style={{ border: `1px solid ${BORDER}`, background: BASE_BG }}>
              {fmtKhr(p.totals.promotion)}
            </td>
          </tr>
        </tfoot>
      </table>
      {/* Footer wrapper: same min-width as the table (sum of the column
          minimums ~= 1312px) so the verification section always spans the
          full (possibly scrolled) report width — a smaller value leaves an
          empty gap at the right when the table scrolls. */}
      <div style={{ minWidth: footerMinW }}>
        {p.footer}
      </div>
    </div>
  );
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
function KH_TITLE(r: LedgerResponse, count: number): string {
  return `${r.title} — ${r.team} / ${r.agentUsername} (${count} transactions)`;
}

// ============================================================================
// Excel export — real .xlsx (styled cells via xlsx-js-style): merged headers,
// group colors, Khmer labels, numeric currency cells, total + verification.
// ============================================================================

async function exportXls(
  report: LedgerResponse,
  rows: LedgerRowData[],
  rangeL: string,
  verification?: VerificationExport | null,
  screenTotals?: { deposit: { USD: number; KHR: number }; withdraw: { USD: number; KHR: number }; net: { USD: number; KHR: number }; promotion: number },
  hasFilters?: boolean
): Promise<void> {
  const buf = await buildDailyWorkbook({
    report: { title: report.title, team: report.team, agentUsername: report.agentUsername },
    rows: rows.map((r) => ({
      account: r.account,
      name: r.name,
      bankIn: r.bankIn,
      firstTime: r.firstTime,
      deposit: r.deposit,
      withdraw: r.withdraw,
      net: r.net,
      promotion: r.promotion,
      channels: r.channels,
    })),
    rangeLabel: rangeL,
    verification: verification ?? null,
    screenTotals: screenTotals ?? null,
    hasFilters: !!hasFilters,
  });
  const blob = new Blob([buf as BlobPart], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
    const hhmm = new Date().toTimeString().slice(0, 5).replace(":", "");
  a.download = `sb24-${report.team}-${report.rangeUsed.start}-daily-${hhmm}.xlsx`;
  a.click();
  URL.revokeObjectURL(url);
}

function printHtml(
  report: LedgerResponse,
  rows: LedgerRowData[],
  rangeL: string,
  verification?: VerificationExport | null,
  screenTotals?: { deposit: { USD: number; KHR: number }; withdraw: { USD: number; KHR: number }; net: { USD: number; KHR: number }; promotion: number },
  hasFilters?: boolean
): string {
  const money = (v: number | null, khr: boolean) => (v == null ? "" : khr ? `${Math.round(v).toLocaleString("en-US")}៛` : fmtUsd(v));
  const body = rows.map((r, i) => {
  const isWater = r.account === "លុយទឹក";
  const fill = isWater ? ' style="background:#FFF2CC"' : "";
  return `
<tr${fill}>
  <td class="c"${fill}>${i + 1}</td><td class="c"${fill}>${fmtKhmerTime(r.firstTime)}</td>
  <td${isWater ? ' style="background:#FFF2CC;font-weight:bold"' : ""}>${escapeHtml(r.name || "")}</td><td${fill}><b>${escapeHtml(r.account)}</b></td><td class="c"${fill}>${escapeHtml(r.bankIn)}</td><td${fill}>${escapeHtml(r.channels.join(", "))}</td>
  <td class="r${(r.deposit.USD ?? 0) < 0 ? " neg" : ""}"${fill}>${money(r.deposit.USD, false)}</td>
  <td class="r${(r.deposit.KHR ?? 0) < 0 ? " neg" : ""}"${fill}>${money(r.deposit.KHR, true)}</td>
  <td class="r${(r.withdraw.USD ?? 0) < 0 ? " neg" : ""}"${fill}>${money(r.withdraw.USD, false)}</td>
  <td class="r${(r.withdraw.KHR ?? 0) < 0 ? " neg" : ""}"${fill}>${money(r.withdraw.KHR, true)}</td>
  <td class="r${(r.net.USD ?? 0) < 0 ? " neg" : ""}"${fill}>${money(r.net.USD, false)}</td>
  <td class="r${(r.net.KHR ?? 0) < 0 ? " neg" : ""}"${fill}>${money(r.net.KHR, true)}</td>
  <td class="r"${fill}>${money(r.promotion, true)}</td>
</tr>`;}).join("");
  const t = screenTotals ?? report.totals;
  const totalLabel = hasFilters ? "Total (filtered)" : "Total";
  return `<html><head><meta charset="utf-8"/><title>${escapeHtml(report.title)}</title><style>
@page { size: A4 landscape; margin: 10mm; }
body { font-family: 'Khmer Battambang','Niroth',Arial; font-size: 11px; }
table { border-collapse: collapse; width: 100%; }
th, td { border: 1px solid #9DA6B5; padding: 2px 6px; }
thead { display: table-header-group; }
.r { text-align: right; font-variant-numeric: tabular-nums; } .c { text-align: center; }
.neg { color: #C00000; }
tr:hover { background: #F2F7EC; }
</style></head><body>
<table>
<tr><th colspan="7" style="text-align:left;font-size:14px">${KH_TITLE(report, rows.length)}</th><th colspan="6" style="text-align:right">${escapeHtml(rangeL)}</th></tr>
<tr><th rowspan="2" style="background:#C6E0B4">NO.</th><th rowspan="2" style="background:#C6E0B4">TIME</th><th rowspan="2" style="background:#C6E0B4">Name</th><th rowspan="2" style="background:#C6E0B4">Account ID</th><th rowspan="2" style="background:#C6E0B4">Bank IN</th><th rowspan="2" style="background:#C6E0B4">Game Type</th><th colspan="2" style="background:#548235;color:#fff">ដាក់លុយ</th><th colspan="2" style="background:#C00000;color:#fff">ដកលុយ</th><th colspan="2" style="background:#2876B5;color:#fff">ចំណេញ ខាត</th><th rowspan="2" style="background:#C6E0B4">Promotion / លុយថែម</th></tr>
<tr><th style="background:#A9D08E">USD</th><th style="background:#A9D08E">KHR</th><th style="background:#F4B6B6">USD</th><th style="background:#F4B6B6">KHR</th><th style="background:#BDD7EE">USD</th><th style="background:#BDD7EE">KHR</th></tr>
${body}
<tr style="font-weight:bold;background:#F1F3F7"><td colspan="6" style="text-align:right">${totalLabel}</td><td class="r">${money(t.deposit.USD, false)}</td><td class="r">${money(t.deposit.KHR, true)}</td><td class="r">${money(t.withdraw.USD, false)}</td><td class="r">${money(t.withdraw.KHR, true)}</td><td class="r">${money(t.net.USD, false)}</td><td class="r">${money(t.net.KHR, true)}</td><td class="r">${money(t.promotion, true)}</td></tr>
${verificationPrintHtml(verification)}
</table></body></html>`;
}

// ---------------------------------------------------------------------------

export default Sb24DailyReportsPage;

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
          <button type="button" onClick={p.onShowPassword} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#A0A0B2] hover:text-[#6B7280]">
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


// --- verification export block: two panels USD left / KHR right ---

function verificationPrintHtml(verification?: VerificationExport | null): string {
  if (!verification || (verification.usd.length === 0 && verification.khr.length === 0)) return "";
  const panel = (header: string, bg: string, rows: { label: string; value: string; kind: string; statusLabel?: string }[]): string => {
    const trs = rows.map((r) => {
      const bold = r.kind === "final" || r.kind === "result" ? "font-weight:bold;" : "";
      const tag = r.statusLabel && r.kind === "result" ? ` (${r.statusLabel})` : "";
      const dark = r.kind === "final" ? "background:#A9D08E;color:#17212B;" : "";
      const valueBg = r.label === "លុយរបាយការណ៍" ? "#EAEDEF" : "#FFFFFF";
      return `<tr><td style="border:1px solid #9DA6B5;background:#F1F3F7;${bold}">${escapeHtml(r.label)}${tag}</td><td style="border:1px solid #9DA6B5;${bold}${dark}background:${valueBg};text-align:right;">${escapeHtml(r.value || "—")}</td></tr>`;
    }).join("");
    return `<table style="border-collapse:collapse;width:100%;font-size:11px">
      <tr><th colspan="2" style="background:${bg};color:#fff;border:1px solid #9DA6B5;padding:3px">${header}</th></tr>
      ${trs}
    </table>`;
  };
  return `<tr><td colspan="13" style="padding:6px 4px 2px;background:#F1F3F7;font-weight:bold;border:1px solid #9DA6B5">លទ្ធផលផ្ទៀងផ្ទាត់</td></tr>
  <tr><td colspan="13" style="padding:0 4px 6px">
    <table style="width:100%;table-layout:fixed"><tr style="vertical-align:top">
      ${panel("USD ($)", "#2F6FED", verification.usd)}
      ${panel("KHR (៛)", "#2E7D32", verification.khr)}
      ${panel("Bank Balance", "#B08D2E", verification.bank ?? [])}
    </tr></table>
    ${(verification.final ?? []).length > 0 ? `
    <table style="width:100%;table-layout:fixed;margin-top:5px">
      <tr><th colspan="2" style="background:#375623;color:#fff;border:1px solid #9DA6B5;padding:3px">ផ្ទៀងផ្ទាត់ចុងក្រោយ — លុយចំណេញ ខាត សរុប</th></tr>
      ${(verification.final ?? []).map((r) => {
        const vTrim = (r.value || "").trim();
        const neg = r.kind === "final" && (vTrim.startsWith("−") || vTrim.startsWith("("));
        const bold = r.kind === "final" ? `font-weight:bold;background:${neg ? "#C00000;color:#FFFFFF;" : "#A9D08E;"}` : "";
        return `<tr><td style="border:1px solid #9DA6B5;background:#F1F3F7;${bold}">${escapeHtml(r.label)}</td><td style="border:1px solid #9DA6B5;text-align:right;${bold}">${escapeHtml(r.value || "—")}</td></tr>`;
      }).join("")}
    </table>` : ""}
  </td></tr>`;
}
