"use client";

// SB24 → API Configurations. One external partner connection per existing
// team. Teams are never registered by hand — they come from the live Teams
// Engine via GET /api/admin/sb24/config, so new/renamed/disabled teams
// always appear with the correct lifecycle state.

import { useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  Network, RefreshCw, Search, CheckCircle2, XCircle, Eye, EyeOff,
  ScrollText, Clock, Server, KeyRound, ShieldCheck,
} from "lucide-react";
import {
  CONNECTION_STATUSES,
  PublicSB24Config,
  SB24StatusSummary,
  formatDateTime,
  statusBadge,
} from "./shared";

interface TeamRow {
  team: string;
  config: Omit<PublicSB24Config, "team"> | null;
}

const SORT_KEYS = {
  team: (r: TeamRow) => r.team,
  status: (r: TeamRow) => (r.config?.connectionStatus || "NOT_CONFIGURED"),
  updated: (r: TeamRow) => (r.config?.lastConfigUpdate as string) || "",
  lastConnect: (r: TeamRow) => (r.config?.lastSuccessfulConnect as string) || "",
} as const;
type SortKey = keyof typeof SORT_KEYS;

export function Sb24ApiConfigurationsPage() {
  const [rows, setRows] = useState<TeamRow[]>([]);
  const [summary, setSummary] = useState<SB24StatusSummary | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [sortKey, setSortKey] = useState<SortKey>("team");

  const [logsTeam, setLogsTeam] = useState<string | null>(null);
  const [testingTeam, setTestingTeam] = useState<string | null>(null);
  const [flash, setFlash] = useState<{ team: string; ok: boolean; message: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/sb24/config", { credentials: "include" });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Failed to load");
      setRows(data.teams || []);
      setSummary(data.summary || null);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    (async () => { await load(); })();
  }, [load]);

  // Open dialog is tracked by team name and derived from fresh rows on every
  // render, so a refresh updates the dialog without an effect round-trip.
  const [dialogTeamName, setDialogTeamName] = useState<string | null>(null);
  const dialogRow: TeamRow | null = dialogTeamName
    ? rows.find((r) => r.team === dialogTeamName) ?? null
    : null;

  const filtered = useMemo(() => {
    let list = rows;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter((r) => r.team.toLowerCase().includes(q) || (r.config?.serverUrl || "").toLowerCase().includes(q) || (r.config?.masterUsername || "").toLowerCase().includes(q));
    }
    if (statusFilter !== "ALL") {
      list = list.filter((r) => (r.config?.connectionStatus || "NOT_CONFIGURED") === statusFilter);
    }
    const copy = [...list];
    copy.sort((a, b) => {
      const va = SORT_KEYS[sortKey](a);
      const vb = SORT_KEYS[sortKey](b);
      return String(va).localeCompare(String(vb));
    });
    return copy;
  }, [rows, search, statusFilter, sortKey]);

  const showFlash = (team: string, ok: boolean, message: string) => {
    setFlash({ team, ok, message });
    setTimeout(() => setFlash(null), 5000);
  };

  const runTest = async (team: string) => {
    setTestingTeam(team);
    try {
      const res = await fetch("/api/admin/sb24/config/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ team }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Connection test failed");
      const r = data.result;
      if (!r.reachable) {
        showFlash(team, false, r.error || "Server unreachable");
      } else if (r.authState && r.authState !== "CONNECTED") {
        // Server answered, but the master login failed — that is a failure,
        // not a success flash.
        showFlash(team, false, r.message || "Master authentication failed");
      } else {
        showFlash(team, true, r.message || `Server reachable (${r.durationMs ?? "?"}ms)`);
      }
      await load();
    } catch (e) {
      showFlash(team, false, e instanceof Error ? e.message : "Connection test failed");
    } finally {
      setTestingTeam(null);
    }
  };

  const setEnabled = async (team: string, enabled: boolean) => {
    try {
      const res = await fetch("/api/admin/sb24/config/enable", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ team, enabled }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Failed to update");
      showFlash(team, true, enabled
        ? "Integration enabled — run a connection test to verify"
        : "Integration disabled — agent sessions disconnected");
      await load();
    } catch (e) {
      showFlash(team, false, e instanceof Error ? e.message : "Failed to update");
    }
  };

  const cards: { label: string; value: number; tone: string }[] = [
    { label: "Total Teams", value: summary?.totalTeams ?? 0, tone: "text-[#212529]" },
    { label: "Configured Teams", value: summary?.configured ?? 0, tone: "text-[#1D4ED8]" },
    { label: "Connected Teams", value: summary?.connected ?? 0, tone: "text-[#047857]" },
    { label: "Connection Errors", value: summary?.errors ?? 0, tone: "text-[#B91C1C]" },
    { label: "Not Configured", value: summary?.notConfigured ?? 0, tone: "text-[#6B7280]" },
  ];

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-center gap-3">
        <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-[#1D4ED8] to-[#8B5CF6] flex items-center justify-center shadow-[0_6px_16px_rgba(29,78,216,0.28)]">
          <Network className="w-5 h-5 text-white" />
        </div>
        <div>
          <h1 className="text-[22px] font-bold text-[#212529]">API Configurations</h1>
          <p className="text-[14px] text-[#6B7280] mt-0.5">
            Manage SB24 API connections for existing teams
          </p>
        </div>
        <Button
          variant="outline"
          onClick={() => { setIsLoading(true); load(); }}
          className="ml-auto bg-white hover:bg-[#F4F5F7] gap-2"
          disabled={isLoading}
        >
          <RefreshCw className={`w-4 h-4 ${isLoading ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      {error && (
        <div className="flex items-center gap-2 p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[13px] text-[#B91C1C]">
          <XCircle className="w-4 h-4" /> {error}
        </div>
      )}

      {/* Summary cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3">
        {cards.map((c) => (
          <div key={c.label} className="bg-white rounded-xl border border-[#E2E8F0] p-4 shadow-sm">
            <div className={`text-[24px] font-bold ${c.tone}`}>{c.value}</div>
            <div className="text-[12.5px] text-[#6B7280] mt-0.5">{c.label}</div>
          </div>
        ))}
      </div>

      {/* Table card */}
      <div className="bg-white rounded-xl border border-[#E2E8F0] shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E2E8F0] flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-4 h-4 text-[#A0A0B2] absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search team, URL, master user…"
              className="pl-9 text-[13px] bg-white"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="text-[13px] border border-[#E2E8F0] rounded-lg px-3 py-2 bg-white text-[#495057]"
          >
            <option value="ALL">All statuses</option>
            {CONNECTION_STATUSES.map((s) => (
              <option key={s} value={s}>{statusBadge(s).label}</option>
            ))}
          </select>
          <select
            value={sortKey}
            onChange={(e) => setSortKey(e.target.value as SortKey)}
            className="text-[13px] border border-[#E2E8F0] rounded-lg px-3 py-2 bg-white text-[#495057]"
          >
            <option value="team">Sort: Team</option>
            <option value="status">Sort: Status</option>
            <option value="updated">Sort: Last updated</option>
            <option value="lastConnect">Sort: Last connection</option>
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead>
              <tr className="bg-[#F8FAFC] text-[#495057] text-left">
                <th className="px-5 py-3 font-semibold whitespace-nowrap">Team</th>
                <th className="px-3 py-3 font-semibold whitespace-nowrap">Server URL</th>
                <th className="px-3 py-3 font-semibold whitespace-nowrap">Master User</th>
                <th className="px-3 py-3 font-semibold whitespace-nowrap">Configuration</th>
                <th className="px-3 py-3 font-semibold whitespace-nowrap">Connection</th>
                <th className="px-3 py-3 font-semibold whitespace-nowrap">Last Success</th>
                <th className="px-3 py-3 font-semibold whitespace-nowrap">Last Updated</th>
                <th className="px-5 py-3 font-semibold whitespace-nowrap text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {isLoading && (
                <tr><td colSpan={8} className="px-5 py-10 text-center text-[#A0A0B2]">Loading teams…</td></tr>
              )}
              {!isLoading && filtered.length === 0 && (
                <tr><td colSpan={8} className="px-5 py-10 text-center text-[#A0A0B2]">No teams match the filter</td></tr>
              )}
              {!isLoading && filtered.map((row) => (
                <TeamConfigRow
                  key={row.team}
                  row={row}
                  testing={testingTeam === row.team}
                  flash={flash?.team === row.team ? flash : null}
                  onConfigure={() => setDialogTeamName(row.team)}
                  onTest={() => runTest(row.team)}
                  onToggle={(enabled) => setEnabled(row.team, enabled)}
                  onLogs={() => setLogsTeam(row.team)}
                />
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {dialogRow && (
        <ConfigureDialog
          row={dialogRow}
          onClose={() => setDialogTeamName(null)}
          onSaved={(msg) => { showFlash(dialogRow.team, true, msg); load(); setDialogTeamName(null); }}
          onRefresh={load}
        />
      )}
      {logsTeam && (
        <LogsDialog team={logsTeam} onClose={() => setLogsTeam(null)} />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

function TeamConfigRow(props: {
  row: TeamRow;
  testing: boolean;
  flash: { ok: boolean; message: string } | null;
  onConfigure: () => void;
  onTest: () => void;
  onToggle: (enabled: boolean) => void;
  onLogs: () => void;
}) {
  const { row, testing, flash } = props;
  const cfg = row.config;
  const badge = statusBadge(cfg?.connectionStatus);
  const enabled = !!cfg?.integrationEnabled;

  return (
    <tr className="border-t border-[#F1F3F7] hover:bg-[#FAFBFE]">
      <td className="px-5 py-3">
        <div className="font-semibold text-[#212529]">{row.team}</div>
        <div className="text-[11.5px] text-[#9CA3AF]">{cfg?.provider || "SB24"}</div>
      </td>
      <td className="px-3 py-3 text-[#495057] max-w-[220px] truncate" title={cfg?.serverUrl || undefined}>
        {cfg?.serverUrl || <span className="text-[#CBD5E1]">—</span>}
      </td>
      <td className="px-3 py-3 text-[#495057]">
        {cfg?.masterUsername || <span className="text-[#CBD5E1]">—</span>}
      </td>
      <td className="px-3 py-3">
        <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11.5px] font-semibold ${badge.className}`}>
          <span className={`w-1.5 h-1.5 rounded-full ${badge.dot}`} />
          {badge.label}
        </span>
      </td>
      <td className="px-3 py-3">
        {!cfg ? (
          <span className="text-[#CBD5E1]">—</span>
        ) : (
          <div className="flex items-center gap-2">
            <span className={`text-[12px] font-semibold ${enabled ? "text-[#047857]" : "text-[#9CA3AF]"}`}>
              {enabled ? "Enabled" : "Disabled"}
            </span>
            <Switch checked={enabled} onCheckedChange={(v) => props.onToggle(v)} />
          </div>
        )}
      </td>
      <td className="px-3 py-3 text-[#6B7280] whitespace-nowrap">{formatDateTime(cfg?.lastSuccessfulConnect)}</td>
      <td className="px-3 py-3 text-[#6B7280] whitespace-nowrap">{formatDateTime(cfg?.lastConfigUpdate)}</td>
      <td className="px-5 py-3 text-right">
        {flash && (
          <div className={`mb-1.5 text-[11.5px] ${flash.ok ? "text-[#047857]" : "text-[#B91C1C]"}`}>
            {flash.message}
          </div>
        )}
        <div className="inline-flex items-center gap-1.5">
          {!cfg ? (
            <Button size="sm" onClick={props.onConfigure} className="bg-gradient-to-r from-[#1D4ED8] to-[#8B5CF6] text-white hover:opacity-90">
              Configure
            </Button>
          ) : (
            <>
              <Button size="sm" variant="outline" className="bg-white text-[#495057] hover:bg-[#F4F5F7]" onClick={props.onTest} disabled={testing}>
                {testing ? "Testing…" : "Test Connection"}
              </Button>
              <Button size="sm" variant="outline" className="bg-white text-[#495057] hover:bg-[#F4F5F7]" onClick={props.onConfigure}>
                Edit
              </Button>
            </>
          )}
          {cfg && (
            <Button size="sm" variant="ghost" className="text-[#6B7280] hover:bg-[#F4F5F7]" title="View connection logs" onClick={props.onLogs}>
              <ScrollText className="w-4 h-4" />
            </Button>
          )}
        </div>
      </td>
    </tr>
  );
}

// ---------------------------------------------------------------------------

function ConfigureDialog(props: { row: TeamRow; onClose: () => void; onSaved: (message: string) => void; onRefresh: () => void }) {
  const { row, onClose, onSaved, onRefresh } = props;
  const cfg = row.config;
  const [serverUrl, setServerUrl] = useState(cfg?.serverUrl || "https://agent.aamm24.me");
  const [apiBaseUrl, setApiBaseUrl] = useState(cfg?.apiBaseUrl || "");
  const [authEndpoint, setAuthEndpoint] = useState(cfg?.authEndpoint || "");
  const [reportEndpoint, setReportEndpoint] = useState(cfg?.reportEndpoint || "");
  const [authMethod, setAuthMethod] = useState(cfg?.authMethod || "FORM");
  const [timeoutMs, setTimeoutMs] = useState(String(cfg?.timeoutMs ?? 20000));
  const [masterUsername, setMasterUsername] = useState(cfg?.masterUsername || "");
  const [masterPassword, setMasterPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [enabled, setEnabled] = useState(!!cfg?.integrationEnabled);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState("");
  const isEdit = !!cfg;
  // Password field is always write-only: blank = keep the stored one.
  const passwordPlaceholder = cfg?.masterUsername ? "•••••••• (stored — type to replace)" : "External master password";

  const save = async () => {
    setError("");
    setSaving(true);
    try {
      const body: Record<string, unknown> = {
        team: row.team,
        serverUrl,
        apiBaseUrl,
        authEndpoint,
        reportEndpoint,
        authMethod,
        timeoutMs: Number(timeoutMs) || 20000,
        masterUsername,
        // The switch is part of the saved state — dropping it silently made
        // "Integration enabled" a no-op in this dialog.
        integrationEnabled: enabled,
      };
      if (masterPassword !== "") body.masterPassword = masterPassword;
      const res = await fetch("/api/admin/sb24/config", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Failed to save");
      onSaved(`Configuration saved (v${data.config?.configVersion ?? "?"}) — run a connection test`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to save");
    } finally {
      setSaving(false);
    }
  };

  const testNow = async () => {
    // Tests the STORED configuration: if the URL is edited the change must be
    // saved first (the route reads the stored row) — make that explicit.
    setError("");
    setTesting(true);
    try {
      if (cfg?.serverUrl && cfg.serverUrl.trim() === serverUrl.trim()) {
        const res = await fetch("/api/admin/sb24/config/test", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ team: row.team }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || "Test failed");
        const r = data.result;
        // Failures stay in the dialog (and refresh the row behind it); only a
        // fully verified result closes it with a flash.
        if (!r.reachable) {
          setError(r.error || "Server unreachable");
          onRefresh();
        } else if (r.authState && r.authState !== "CONNECTED") {
          setError(r.message || "Master authentication failed");
          onRefresh();
        } else {
          onSaved(r.message || `Server reachable (${r.durationMs ?? "?"}ms)`);
        }
      } else {
        setError("Save the new URL first, then test the connection.");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Test failed");
    } finally {
      setTesting(false);
    }
  };

  const field = "text-[13px] bg-white";
  const section = "space-y-1";

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto bg-white">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-[16px]">
            <ShieldCheck className="w-5 h-5 text-[#1D4ED8]" />
            {isEdit ? "Edit Configuration" : "Configure"} — {row.team}
          </DialogTitle>
        </DialogHeader>

        {/* Existing team info (read-only, from the Teams Engine) */}
        <div className="grid grid-cols-3 gap-3 p-3 rounded-lg bg-[#F8FAFC] border border-[#EEF0F5]">
          <div>
            <div className="text-[11px] text-[#9CA3AF] uppercase tracking-wide">Team</div>
            <div className="text-[13.5px] font-semibold text-[#212529]">{row.team}</div>
          </div>
          <div>
            <div className="text-[11px] text-[#9CA3AF] uppercase tracking-wide">Team ID</div>
            <div className="text-[13.5px] text-[#495057]">{cfg?.id || "—"}</div>
          </div>
          <div>
            <div className="text-[11px] text-[#9CA3AF] uppercase tracking-wide">Integration Status</div>
            <div className="text-[13.5px] text-[#495057]">{cfg ? (cfg.integrationEnabled ? "Enabled" : "Disabled") : "Not Configured"}</div>
          </div>
        </div>

        {/* External server */}
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-[13px] font-semibold text-[#495057]">
            <Server className="w-4 h-4 text-[#1D4ED8]" /> External Server
          </div>
          <div className={section}>
            <Label className="text-[12.5px]">Provider Name</Label>
            <Input value={cfg?.provider || "SB24"} disabled className={field} />
          </div>
          <div className={section}>
            <Label className="text-[12.5px]">Server URL</Label>
            <Input value={serverUrl} onChange={(e) => setServerUrl(e.target.value)} placeholder="https://agent.aamm24.me" className={field} />
            <p className="text-[11.5px] text-[#9CA3AF]">HTTPS only. Must be an approved partner domain.</p>
          </div>
          <div className={section}>
            <Label className="text-[12.5px]">API Base URL <span className="text-[#9CA3AF]">(optional)</span></Label>
            <Input value={apiBaseUrl} onChange={(e) => setApiBaseUrl(e.target.value)} placeholder="https://agent.aamm24.me" className={field} />
          </div>
          <div>
            <Label className="text-[12.5px] mb-1 block">Authentication method</Label>
            <select
              value={authMethod}
              onChange={(e) => setAuthMethod(e.target.value)}
              className="text-[13px] border border-[#E2E8F0] rounded-lg px-3 py-2 bg-white text-[#495057] w-full"
            >
              <option value="FORM">Form login (cookie session)</option>
              <option value="TOKEN">Token request</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className={section}>
              <Label className="text-[12.5px]">Request timeout (ms)</Label>
              <Input value={timeoutMs} onChange={(e) => setTimeoutMs(e.target.value)} inputMode="numeric" className={field} />
            </div>
          </div>
          <p className="text-[11.5px] text-[#9CA3AF] flex items-start gap-1.5">
            <Clock className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" />
            Verified authentication/reporting endpoint paths (below) activate automatically once the provider documents its API. Leaving them blank is safe.
          </p>
          <div className="grid grid-cols-2 gap-3">
            <div className={section}>
              <Label className="text-[12.5px]">Auth endpoint <span className="text-[#9CA3AF]">(optional)</span></Label>
              <Input value={authEndpoint} onChange={(e) => setAuthEndpoint(e.target.value)} placeholder="To be confirmed with provider" className={field} />
            </div>
            <div className={section}>
              <Label className="text-[12.5px]">Reporting endpoint <span className="text-[#9CA3AF]">(optional)</span></Label>
              <Input value={reportEndpoint} onChange={(e) => setReportEndpoint(e.target.value)} placeholder="To be confirmed with provider" className={field} />
            </div>
          </div>
        </div>

        {/* Master credentials */}
        <div className="space-y-3 border border-[#EEF0F5] rounded-lg p-3 bg-[#FAFBFE]">
          <div className="flex items-center gap-2 text-[13px] font-semibold text-[#495057]">
            <KeyRound className="w-4 h-4 text-[#1D4ED8]" /> External Master Credentials
          </div>
          <div className={section}>
            <Label className="text-[12.5px]">External Master Username</Label>
            <Input value={masterUsername} onChange={(e) => setMasterUsername(e.target.value)} autoComplete="off" className={field} />
          </div>
          <div className={section}>
            <Label className="text-[12.5px]">External Master Password</Label>
            <div className="relative">
              <Input
                type={showPassword ? "text" : "password"}
                value={masterPassword}
                onChange={(e) => setMasterPassword(e.target.value)}
                placeholder={passwordPlaceholder}
                autoComplete="new-password"
                className={field + " pr-9"}
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#A0A0B2] hover:text-[#6B7280]"
                title={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <p className="text-[11.5px] text-[#9CA3AF]">Stored encrypted at rest. Never displayed back, never sent to the browser after saving.</p>
          </div>
          <div className="flex items-center gap-2 pt-1">
            <Switch checked={enabled} onCheckedChange={setEnabled} id={`sb24-enable-${row.team}`} />
            <Label htmlFor={`sb24-enable-${row.team}`} className="text-[12.5px] text-[#495057]">Integration enabled</Label>
          </div>
        </div>

        {error && (
          <div className="text-[12.5px] text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-3 py-2">
            {error}
          </div>
        )}

        <DialogFooter className="gap-2">
          {isEdit && (
            <Button variant="outline" onClick={testNow} disabled={testing} className="bg-white">
              {testing ? "Testing…" : "Test Connection"}
            </Button>
          )}
          <Button variant="outline" onClick={onClose} className="bg-white">Cancel</Button>
          <Button onClick={save} disabled={saving} className="bg-gradient-to-r from-[#1D4ED8] to-[#8B5CF6] text-white hover:opacity-90">
            {saving ? "Saving…" : "Save Configuration"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------

function LogsDialog(props: { team: string; onClose: () => void }) {
  const { team, onClose } = props;
  const [logs, setLogs] = useState<{
    id: string; action: string; status: string; message: string | null;
    adminName: string | null; durationMs: number | null; createdAt: string;
  }[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/admin/sb24/config/logs?team=${team}`, { credentials: "include" });
        const data = await res.json();
        if (cancelled) return;
        if (!res.ok) throw new Error(data?.error || "Failed to load logs");
        setLogs(data.logs || []);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Failed to load logs");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [team]);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-xl bg-white">
        <DialogHeader>
          <DialogTitle className="text-[16px]">Connection Logs — {team}</DialogTitle>
        </DialogHeader>
        {loading ? (
          <div className="py-10 text-center text-[#A0A0B2] text-[13px]">Loading…</div>
        ) : error ? (
          <div className="py-10 text-center text-[13px] text-[#B91C1C]">{error}</div>
        ) : logs.length === 0 ? (
          <div className="py-10 text-center text-[#A0A0B2] text-[13px]">No connection activity yet</div>
        ) : (
          <div className="max-h-[50vh] overflow-y-auto -mx-2 px-2">
            {logs.map((l) => (
              <div key={l.id} className="flex items-start gap-2.5 py-2 border-b border-[#F1F3F7] last:border-0">
                {l.status === "OK"
                  ? <CheckCircle2 className="w-4 h-4 text-[#10B981] mt-0.5 flex-shrink-0" />
                  : <XCircle className="w-4 h-4 text-[#EF4444] mt-0.5 flex-shrink-0" />}
                <div className="min-w-0 flex-1">
                  <div className="text-[12.5px] text-[#212529]">
                    <span className="font-semibold">{l.action}</span>{" "}
                    <span className={l.status === "OK" ? "text-[#047857]" : "text-[#B91C1C]"}>{l.status}</span>
                    {l.durationMs != null && <span className="text-[#9CA3AF]"> · {l.durationMs}ms</span>}
                  </div>
                  <div className="text-[11.5px] text-[#6B7280] break-words">{l.message}</div>
                  <div className="text-[11px] text-[#B0B4C4]">
                    {formatDateTime(l.createdAt)}{l.adminName ? ` · ${l.adminName}` : ""}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

export default Sb24ApiConfigurationsPage;
