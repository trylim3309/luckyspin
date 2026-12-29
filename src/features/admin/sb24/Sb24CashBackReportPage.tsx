"use client";

// SB24 → Cash Back Report. Per-downline ACCOUNT win/lose detail (the
// provider portal's account detail report, /bff/api/report/accountWinLoseDetail)
// queried over a DATE RANGE — defaults to the trailing week. Same honest
// rules as the Daily Reports: provider values are shown exactly as sent,
// totals are reconciled server-side (VALID / EMPTY / INCOMPLETE / DISCREPANCY
// states surfaced), and nothing is invented.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Coins, RefreshCw, Search, KeyRound, CheckCircle2, XCircle, LogOut,
  AlertTriangle, Download,
} from "lucide-react";
import { AgentSessionInfo, formatDateTime, providerToday, shiftDate } from "./shared";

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

function fmtNum(v: number | null | undefined): string {
  if (v == null) return "";
  return v.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

const STATE_BADGE: Record<AccountDetailResponse["state"], { label: string; className: string }> = {
  VALID: { label: "Verified", className: "bg-[#ECFDF5] text-[#047857] border border-[#A7F3D0]" },
  EMPTY: { label: "Empty range", className: "bg-[#F4F5F7] text-[#6B7280] border border-[#E2E8F0]" },
  INCOMPLETE: { label: "Incomplete", className: "bg-[#FFF7ED] text-[#C2410C] border border-[#FED7AA]" },
  DISCREPANCY: { label: "Mismatch", className: "bg-[#FEFCE8] text-[#A16207] border border-[#FDE68A]" },
};

export function Sb24CashBackReportPage() {
  const [teams, setTeams] = useState<{ team: string; config: { integrationEnabled: boolean } | null }[]>([]);
  const [selectedTeam, setSelectedTeam] = useState("");
  const [session, setSession] = useState<AgentSessionInfo | null>(null);
  const [sessionLoading, setSessionLoading] = useState(true);

  const [agentUsername, setAgentUsername] = useState("");
  const [agentPassword, setAgentPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");

  const TODAY = providerToday();
  const [startDate, setStartDate] = useState(shiftDate(TODAY, -6));
  const [endDate, setEndDate] = useState(TODAY);

  const [search, setSearch] = useState("");
  const [report, setReport] = useState<AccountDetailResponse | null>(null);
  const [reportLoading, setReportLoading] = useState(false);
  const [reportError, setReportError] = useState("");

  const submittedRef = useRef(false);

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

  useEffect(() => {
    (async () => {
      const t = await loadTeams();
      const sess = await restoreSession();
      if (t.length === 1) setSelectedTeam(t[0].team);
      if (sess) await fetchReport({ start: startDate, end: endDate });
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
  }, []);

  // ---------------------------------------------------------------- derived

  const filtered = useMemo(() => {
    const rows = Array.isArray(report?.rows) ? report!.rows : [];
    if (!search.trim()) return rows;
    const q = search.trim().toLowerCase();
    return rows.filter(
      (r) => r.username.toLowerCase().includes(q) || (r.name || "").toLowerCase().includes(q)
    );
  }, [report, search]);

  const totals = useMemo(() => {
    const sum = (sel: (r: AccountDetailRow) => number | null) =>
      (Array.isArray(filtered) ? filtered : []).reduce((acc, r) => acc + (typeof sel(r) === "number" ? (sel(r) as number) : 0), 0);
    return {
      betAmount: sum((r) => r.betAmount),
      validAmount: sum((r) => r.validAmount),
      amountWin: sum((r) => r.amountWin),
      commission: sum((r) => r.commission),
    };
  }, [filtered]);

  const downloadCsv = () => {
    if (!report || filtered.length === 0) return;
    const esc = (v: unknown) => {
      const s = v == null ? "" : String(v);
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [
      ["NO.", "Account", "Name", "Role", "Currency", "Bet Amount", "Valid Amount", "Win Amount", "Commission"].join(","),
      ...filtered.map((r, i) =>
        [i + 1, r.username, r.name ?? "", r.role, r.currency ?? "", r.betAmount ?? "", r.validAmount ?? "", r.amountWin ?? "", r.commission ?? ""].map(esc).join(",")
      ),
      ["", "Total", "", "", "", totals.betAmount, totals.validAmount, totals.amountWin, totals.commission].map(esc).join(","),
    ];
    const blob = new Blob(["\uFEFF" + lines.join("\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `sb24-cash-back-${startDate}_to_${endDate}${filtered.length !== report.rows.length ? "-filtered" : ""}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const needsLogin = !sessionLoading && !session;
  const badge = report ? STATE_BADGE[report.state] : null;

  // ---------------------------------------------------------------- render

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-center gap-3">
        <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-[#1D4ED8] to-[#8B5CF6] flex items-center justify-center shadow-[0_6px_16px_rgba(29,78,216,0.28)]">
          <Coins className="w-5 h-5 text-white" />
        </div>
        <div>
          <h1 className="text-[22px] font-bold text-[#212529]">Cash Back Report</h1>
          <p className="text-[13px] text-[#6B7280] mt-0.5">
            Per-account win/lose detail (account detail report)
          </p>
        </div>
        {session && (
          <Button
            variant="outline"
            onClick={() => fetchReport({ start: startDate, end: endDate })}
            className="ml-auto bg-white hover:bg-[#F4F5F7] gap-2"
            disabled={reportLoading}
          >
            <RefreshCw className={`w-4 h-4 ${reportLoading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        )}
        {session && (
          <Button variant="outline" onClick={disconnect} className="bg-white hover:bg-[#F4F5F7] gap-2 text-[#B91C1C]" title="Disconnect the external agent session">
            <LogOut className="w-4 h-4" /> Disconnect
          </Button>
        )}
      </div>

      {session && (
        <div className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-white border border-[#E2E8F0] text-[13px]">
          <CheckCircle2 className="w-4 h-4 text-[#10B981]" />
          <span className="text-[#212529] font-semibold">{session.agentUsername}</span>
          <span className="text-[#9CA3AF]">· {session.team}</span>
          <span className="text-[#9CA3AF]">· last used {formatDateTime(session.createdAt)}</span>
        </div>
      )}

      {needsLogin && (
        <div className="max-w-xl bg-white rounded-xl border border-[#E2E8F0] shadow-sm p-6">
          <div className="flex items-center gap-2 mb-1">
            <KeyRound className="w-5 h-5 text-[#1D4ED8]" />
            <h2 className="text-[16px] font-semibold text-[#212529]">Login</h2>
          </div>
          <p className="text-[12.5px] text-[#6B7280] mb-5">
            Sign in with an external agent account to load its account detail report.
            Agent credentials are only for SB24 — the password is never stored.
          </p>
          {teams.length > 1 && (
            <div className="mb-4">
              <Label className="text-[12.5px] mb-1 block">Team</Label>
              <select
                value={selectedTeam}
                onChange={(e) => setSelectedTeam(e.target.value)}
                className="text-[13px] border border-[#E2E8F0] rounded-lg px-3 py-2 bg-white text-[#495057] w-full"
              >
                <option value="">Select a team…</option>
                {teams.map((t) => (
                  <option key={t.team} value={t.team}>{t.team}</option>
                ))}
              </select>
            </div>
          )}
          <label className="block mb-4">
            <Label className="text-[12.5px] mb-1 block">External Agent Username</Label>
            <Input value={agentUsername} onChange={(e) => setAgentUsername(e.target.value)} autoComplete="off" className="text-[13px]" />
          </label>
          <label className="block mb-5">
            <Label className="text-[12.5px] mb-1 block">External Agent Password</Label>
            <div className="relative">
              <Input
                type={showPassword ? "text" : "password"}
                value={agentPassword}
                onChange={(e) => setAgentPassword(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") handleLogin(); }}
                autoComplete="new-password"
                className="text-[13px] pr-9"
              />
              <button type="button" onClick={() => setShowPassword((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#A0A0B2] hover:text-[#6B7280]"
                title={showPassword ? "Hide password" : "Show password"}>
                {showPassword ? "🙈" : "👁"}
              </button>
            </div>
          </label>
          {formError && (
            <div className="text-[12.5px] text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-3 py-2 mb-4">
              {formError}
            </div>
          )}
          <Button
            onClick={handleLogin}
            disabled={submitting}
            className="bg-gradient-to-r from-[#1D4ED8] to-[#8B5CF6] text-white hover:opacity-90"
          >
            {submitting ? "Signing in…" : "Sign in"}
          </Button>
        </div>
      )}

      {session && (
        <>
          {/* Filters */}
          <div className="bg-white rounded-xl border border-[#E2E8F0] shadow-sm px-5 py-4 flex flex-wrap items-end gap-3">
            <div>
              <Label className="text-[12px] text-[#9CA3AF] mb-1 block">From</Label>
              <Input
                type="date"
                value={startDate}
                max={endDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="text-[13px] bg-white"
              />
            </div>
            <div>
              <Label className="text-[12px] text-[#9CA3AF] mb-1 block">To</Label>
              <Input
                type="date"
                value={endDate}
                min={startDate}
                max={TODAY}
                onChange={(e) => setEndDate(e.target.value)}
                className="text-[13px] bg-white"
              />
            </div>
            <Button
              onClick={() => fetchReport({ start: startDate, end: endDate })}
              disabled={reportLoading}
              className="bg-gradient-to-r from-[#1D4ED8] to-[#8B5CF6] text-white hover:opacity-90"
            >
              {reportLoading ? "Loading…" : "Load report"}
            </Button>
            <div className="relative flex-1 min-w-[180px] max-w-xs ml-auto">
              <Search className="w-4 h-4 text-[#A0A0B2] absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search account or name…"
                className="pl-9 text-[13px] bg-white"
              />
            </div>
            <Button variant="outline" onClick={downloadCsv} disabled={!report || filtered.length === 0} className="bg-white gap-2">
              <Download className="w-4 h-4" /> CSV
            </Button>
          </div>

          {reportError && (
            <div className="flex items-center gap-2 p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[13px] text-[#B91C1C]">
              <XCircle className="w-4 h-4" /> {reportError}
            </div>
          )}

          {/* State + provider summary */}
          {badge && (
            <div className="flex flex-wrap items-center gap-3 px-4 py-3 rounded-lg bg-white border border-[#E2E8F0] text-[13px]">
              <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[12px] font-semibold ${badge.className}`}>
                {badge.label}
              </span>
              {report?.complete === false && (
                <span className="text-[#C2410C] flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5" /> Pagination ended early — rows may be missing
                </span>
              )}
              {report?.discrepancy && <span className="text-[#A16207]">{report.discrepancy}</span>}
              {report?.state === "VALID" && !report.discrepancy && (
                <span className="text-[#6B7280]">Totals verified against row sums</span>
              )}
              <span className="ml-auto text-[#9CA3AF]">
                {report?.rows.length ?? 0} accounts · {startDate} → {endDate}
                {report?.currency ? ` · ${report.currency}` : ""} · fetched {formatDateTime(report?.fetchedAt)}
              </span>
            </div>
          )}

          {report?.providerTotals && Object.keys(report.providerTotals).length > 0 && (
            <div className="bg-[#F8FAFC] rounded-xl border border-[#EEF0F5] px-5 py-4">
              <div className="text-[11.5px] text-[#9CA3AF] uppercase tracking-wide mb-2">Provider summary (whole range, as sent)</div>
              <div className="flex flex-wrap gap-x-8 gap-y-2 text-[13px] text-[#212529]">
                {Object.entries(report.providerTotals).map(([k, v]) => (
                  <div key={k} className="flex flex-col">
                    <span className="text-[11px] text-[#9CA3AF]">{k}</span>
                    <span className="font-semibold tabular-nums">{typeof v === "number" ? fmtNum(v) : (v == null ? "—" : String(v))}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Table */}
          <div className="bg-white rounded-xl border border-[#E2E8F0] shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-[13px]">
                <thead>
                  <tr className="bg-[#F8FAFC] text-[#495057] text-left">
                    <th className="px-4 py-3 font-semibold w-12">NO.</th>
                    <th className="px-3 py-3 font-semibold">Account</th>
                    <th className="px-3 py-3 font-semibold">Name</th>
                    <th className="px-3 py-3 font-semibold">Role</th>
                    <th className="px-3 py-3 font-semibold text-right">Bet Amount</th>
                    <th className="px-3 py-3 font-semibold text-right">Valid Amount</th>
                    <th className="px-3 py-3 font-semibold text-right">Win Amount</th>
                    <th className="px-4 py-3 font-semibold text-right">Commission</th>
                  </tr>
                </thead>
                <tbody>
                  {reportLoading && (
                    <tr><td colSpan={8} className="px-4 py-10 text-center text-[#A0A0B2]">Loading report…</td></tr>
                  )}
                  {!reportLoading && filtered.length === 0 && report && (
                    <tr><td colSpan={8} className="px-4 py-10 text-center text-[#A0A0B2]">
                      {search ? "No accounts match the search" : "No accounts in this range"}
                    </td></tr>
                  )}
                  {!reportLoading && filtered.map((r, i) => (
                    <tr key={r.downUserId ?? `${r.username}-${i}`} className="border-t border-[#F1F3F7] hover:bg-[#FAFBFE]">
                      <td className="px-4 py-2.5 text-[#9CA3AF] tabular-nums">{i + 1}</td>
                      <td className="px-3 py-2.5 font-semibold text-[#212529]">{r.username}</td>
                      <td className="px-3 py-2.5 text-[#495057] max-w-[220px] truncate" title={r.name || undefined}>{r.name || ""}</td>
                      <td className="px-3 py-2.5 text-[#6B7280]">{r.role}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{fmtNum(r.betAmount)}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{fmtNum(r.validAmount)}</td>
                      <td className={`px-3 py-2.5 text-right tabular-nums ${(r.amountWin ?? 0) < 0 ? "text-[#B91C1C]" : ""}`}>{fmtNum(r.amountWin)}</td>
                      <td className={`px-4 py-2.5 text-right tabular-nums ${(r.commission ?? 0) < 0 ? "text-[#B91C1C]" : ""}`}>{fmtNum(r.commission)}</td>
                    </tr>
                  ))}
                  {!reportLoading && filtered.length > 0 && (
                    <tr className="border-t-2 border-[#E2E8F0] bg-[#F8FAFC] font-bold text-[#212529]">
                      <td colSpan={4} className="px-4 py-3 text-right">
                        {search ? "Total (filtered)" : "Total"}
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums">{fmtNum(totals.betAmount)}</td>
                      <td className="px-3 py-3 text-right tabular-nums">{fmtNum(totals.validAmount)}</td>
                      <td className={`px-3 py-3 text-right tabular-nums ${totals.amountWin < 0 ? "text-[#B91C1C]" : ""}`}>{fmtNum(totals.amountWin)}</td>
                      <td className={`px-4 py-3 text-right tabular-nums ${totals.commission < 0 ? "text-[#B91C1C]" : ""}`}>{fmtNum(totals.commission)}</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {report && (
            <div className="bg-[#F8FAFC] rounded-xl border border-[#EEF0F5] px-5 py-4 text-[12.5px] text-[#6B7280]">
              Account detail (cash back) report for {report.agentUsername} on {report.team} — values exactly as the provider reported for {startDate} → {endDate}.
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default Sb24CashBackReportPage;
