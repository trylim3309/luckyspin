"use client";

import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { Users, RefreshCw, Download, ChevronLeft, ChevronRight } from "lucide-react";
import { openTelegram } from "@/lib/telegram-link";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Search } from "lucide-react";
import { LeadAvatar } from "@/features/admin/telegram/LeadAvatar";

interface TelegramLead {
  id: string;
  telegramUserId: string;
  firstName: string | null;
  lastName: string | null;
  username: string | null;
  phone: string | null;
  status: string;
  leadScore: number;
  lastActive: string | null;
  telegramContactStatus: string | null;
  companyGroupStatus: string | null;
  sourceGroups: string | null;
  tags: string | null;
  createdAt: string;
  updatedAt: string;
  syncedAt: string | null;
}

const LEAD_STATUSES = [
  { key: "new", label: "New", color: "#3B82F6", text: "#1D4ED8" },
  { key: "contacted", label: "Contacted", color: "#F97316", text: "#C2410C" },
  { key: "interested", label: "Interested", color: "#F59E0B", text: "#B45309" },
  { key: "follow_up", label: "Follow Up", color: "#8B5CF6", text: "#6D28D9" },
  { key: "customer", label: "Customer", color: "#10B981", text: "#047857" },
  { key: "not_interested", label: "Not Interested", color: "#6B7280", text: "#4B5563" },
  { key: "blocked", label: "Blocked", color: "#EF4444", text: "#B91C1C" },
  { key: "archived", label: "Archived", color: "#9CA3AF", text: "#6B7280" },
] as const;

const STATUS_META: Record<string, (typeof LEAD_STATUSES)[number]> = Object.fromEntries(
  LEAD_STATUSES.map((s) => [s.key, s])
);

const STATUS_PILL = (status: string) => {
  const meta = STATUS_META[String(status ?? "")];
  if (!meta) return <span className="text-[12px] text-[#A0A0B2]">{String(status ?? "")}</span>;
  return (
    <span
      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold w-fit"
      style={{ background: meta.color + "14", color: meta.text }}
    >
      <span className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ background: meta.color }} />
      {meta.label}
    </span>
  );
};

const LAST_ACTIVE_OPTIONS = [
  { key: "all", label: "All Activity" },
  { key: "online", label: "Online" },
  { key: "recently", label: "Recently" },
  { key: "last_week", label: "Last Week" },
  { key: "last_month", label: "Last Month" },
  { key: "long_ago", label: "Long Ago" },
  { key: "hidden", label: "Hidden" },
];


// Presence chips: Telegram's own presence buckets, with the colors the
// status system already speaks (online = green, recently = teal, …)
const PRESENCE_STYLES: Record<string, { label: string; bg: string; text: string } | undefined> = {
  online: { label: "Online", bg: "#ECFDF5", text: "#059669" },
  recently: { label: "Recently", bg: "#ECFEFF", text: "#0E7490" },
  last_week: { label: "Last Week", bg: "#EFF6FF", text: "#2563EB" },
  last_month: { label: "Last Month", bg: "#FEF3C7", text: "#B45309" },
  long_ago: { label: "Long Ago", bg: "#F3F4F6", text: "#6B7280" },
  hidden: { label: "Hidden", bg: "#FEF2F2", text: "#DC2626" },
};

const PRESENCE_PILL = (value: string | null | undefined) => {
  const key = String(value ?? "").trim().toLowerCase().replace(/ /g, "_");
  const meta = PRESENCE_STYLES[key];
  if (!meta) {
    return <span className="text-[12px] text-[#A0A0B2]">—</span>;
  }
  return (
    <span
      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11.5px] font-semibold w-fit whitespace-nowrap"
      style={{ background: meta.bg, color: meta.text }}
    >
      <span className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ background: meta.text }} />
      {meta.label}
    </span>
  );
};

export default function TelegramLeadsPage() {
  const router = useRouter();
  const [leads, setLeads] = useState<TelegramLead[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(1);
  const [page, setPage] = useState(1);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [groups, setGroups] = useState<string[]>([]);

  // Filters
  const [search, setSearch] = useState("");
  const [hasUsername, setHasUsername] = useState("all");
  const [hasPhone, setHasPhone] = useState("all");
  const [lastActive, setLastActive] = useState("all");
  const [sourceGroup, setSourceGroup] = useState("");

  const fetchData = useCallback(async (opts?: { silent?: boolean }) => {
    if (!opts?.silent) setIsLoading(true);
    try {
      const params = new URLSearchParams({ page: String(page), limit: "50", hasUsername, hasPhone, lastActive });
      if (search.trim()) params.set("search", search.trim());
      if (sourceGroup.trim()) params.set("sourceGroup", sourceGroup.trim());
      const res = await fetch(`/api/admin/telegram/leads?${params}`, { credentials: "include" });
      const data = await res.json();
      setLeads(data.leads || []);
      setTotal(data.total || 0);
      setPages(data.pages || 1);
      setCounts(data.counts || {});
      setLastSyncedAt(data.lastSyncedAt || null);
      setGroups(data.groups || []);
    } catch (e) {
      console.error(e);
    } finally {
      setIsLoading(false);
    }
  }, [page, hasUsername, hasPhone, lastActive, search, sourceGroup]);

  useEffect(() => {
    // Deferred: keeps the loading state change out of the effect's sync path
    const t = setTimeout(() => fetchData(), 0);
    return () => clearTimeout(t);
  }, [fetchData]);

  // MDM -> luckyspin sync (the "Refresh leads" button)
  const handleSync = async () => {
    setIsSyncing(true);
    try {
      const res = await fetch("/api/admin/telegram/leads/sync", { method: "POST", credentials: "include" });
      const data = await res.json();
      if (!res.ok) {
        alert(data.error || "Sync failed");
        return;
      }
      setPage(1);
      await fetchData({ silent: true });
      const created = typeof data.created === "number" ? data.created : 0;
      const updated = typeof data.updated === "number" ? data.updated : 0;
      const seconds = typeof data.seconds === "number" ? data.seconds : "?";
      alert(`Leads synced from MDM in ${seconds}s\nNew: ${created} · Updated: ${updated}\nTotal in luckyspin: ${total + created || data.synced}`);
    } catch (e) {
      console.error(e);
      alert("Sync failed");
    } finally {
      setIsSyncing(false);
    }
  };

  // Live Telegram presence via the MDM backend (Telethon) for the visible rows
  const [isRefreshingPresence, setIsRefreshingPresence] = useState(false);
  const handleRefreshPresence = async () => {
    const ids = leads.map((l) => l.id);
    if (ids.length === 0) return;
    setIsRefreshingPresence(true);
    try {
      const res = await fetch("/api/presence-refresh", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ leadIds: ids }),
      });
      const data = await res.json();
      if (!res.ok) {
        alert(data.error || "Presence refresh failed");
        return;
      }
      await fetchData({ silent: true });
    } catch (e) {
      console.error(e);
      alert("Presence refresh failed");
    } finally {
      setIsRefreshingPresence(false);
    }
  };

  const exportCsv = () => {
    const header = ["Telegram User ID", "First Name", "Last Name", "Username", "Phone", "Status", "Last Active", "Groups"];
    const rows = leads.map((l) => [
      l.telegramUserId, l.firstName ?? "", l.lastName ?? "", l.username ?? "", l.phone ?? "",
      l.status, l.lastActive ?? "", l.sourceGroups ?? "",
    ]);
    const csv = [header, ...rows].map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `telegram-leads-p${page}.csv`;
    a.click();
  };


  return (
    <div className="space-y-4">
      {/* Page header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-[#1D4ED8] to-[#8B5CF6] flex items-center justify-center shadow-[0_6px_16px_rgba(29,78,216,0.28)]">
            <Users className="w-5 h-5 text-white" />
          </div>
          <div>
            <h1 className="text-[22px] font-bold text-[#212529]">Telegram Leads</h1>
            <p className="text-[13px] text-[#6B7280]">
              {total.toLocaleString()} leads · {lastSyncedAt ? `last synced ${new Date(lastSyncedAt).toLocaleString()}` : "not synced yet"}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={handleRefreshPresence}
            disabled={isRefreshingPresence || leads.length === 0}
            className="flex items-center gap-2 px-4 py-2 bg-white border border-[#E2E8F0] rounded-lg text-[13px] font-medium text-[#495057] hover:bg-[#F8F9FA] transition-all disabled:opacity-50"
            title="Read live Telegram presence (online / recently / …) for this page's leads via the MDM system"
          >
            <RefreshCw className={`w-4 h-4 ${isRefreshingPresence ? "animate-spin" : ""}`} />
            {isRefreshingPresence ? "Reading presence..." : "Refresh presence"}
          </button>
          <button
            onClick={exportCsv}
            className="flex items-center gap-2 px-4 py-2 bg-white border border-[#E2E8F0] rounded-lg text-[13px] font-medium text-[#495057] hover:bg-[#F8F9FA] transition-all"
          >
            <Download className="w-4 h-4" />
            Export CSV
          </button>
          <button
            onClick={handleSync}
            disabled={isSyncing}
            className="flex items-center gap-2 px-4 py-2 text-white rounded-lg text-[13px] font-semibold transition-all disabled:opacity-60 shadow-[0_6px_16px_rgba(29,78,216,0.28)]"
            style={{ background: "linear-gradient(135deg, #1D4ED8, #2563EB)" }}
            title="Pull the latest leads from the MDM (tele_crm) system — MDM must be running"
          >
            <RefreshCw className={`w-4 h-4 ${isSyncing ? "animate-spin" : ""}`} />
            {isSyncing ? "Syncing from MDM..." : "Sync from MDM"}
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl border border-[#EAEBF1] shadow-[0_1px_3px_rgba(15,20,40,0.05)] overflow-hidden">
        {/* Filters toolbar — inside the table card */}
        <div className="px-4 py-3 border-b border-[#EAEBF1] bg-white flex items-center gap-2 overflow-x-auto overflow-y-hidden">
        <div className="relative flex-1 min-w-[150px] flex-shrink-0">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[#9BA0B2] pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            placeholder="Search name, username, phone..."
            className="w-full h-9 rounded-lg border border-[#E5E7EF] pl-9 pr-3 text-[13px] bg-[#FAFBFD] outline-none focus:border-[#2563EB] focus:bg-white focus:ring-2 focus:ring-[#2563EB]/12 transition-all"
          />
        </div>
        <Select value={hasUsername} onValueChange={(v) => { setHasUsername(v ?? "all"); setPage(1); }}>
          <SelectTrigger title="Filter by username" className="h-9 rounded-lg border border-[#E5E7EF] bg-white px-3 text-[12.5px] font-medium text-[#333A45] focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/12 outline-none transition-all hover:border-[#D6DAE6]">
            <span>{hasUsername === "all" ? "All Users" : hasUsername === "yes" ? "Has username" : "No username"}</span>
          </SelectTrigger>
          <SelectContent className="max-h-80">
            <SelectItem value="all">All Users</SelectItem>
            <SelectItem value="yes">Has username</SelectItem>
            <SelectItem value="no">No username</SelectItem>
          </SelectContent>
        </Select>
        <Select value={hasPhone} onValueChange={(v) => { setHasPhone(v ?? "all"); setPage(1); }}>
          <SelectTrigger title="Phone filter" className="h-9 rounded-lg border border-[#E5E7EF] bg-white px-3 text-[12.5px] font-medium text-[#333A45] focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/12 outline-none transition-all hover:border-[#D6DAE6]">
            <span>{hasPhone === "all" ? "Phone: All" : hasPhone === "yes" ? "Has phone" : "No phone"}</span>
          </SelectTrigger>
          <SelectContent className="max-h-80">
            <SelectItem value="all">Phone: All</SelectItem>
            <SelectItem value="yes">Has phone</SelectItem>
            <SelectItem value="no">No phone</SelectItem>
          </SelectContent>
        </Select>
        <Select value={lastActive} onValueChange={(v) => { setLastActive(v ?? "all"); setPage(1); }}>
          <SelectTrigger title="Filter by last activity" className="h-9 rounded-lg border border-[#E5E7EF] bg-white px-3 text-[12.5px] font-medium text-[#333A45] focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/12 outline-none transition-all hover:border-[#D6DAE6]">
            <span>{(LAST_ACTIVE_OPTIONS.find((o) => o.key === lastActive) || {}).label || "All Activity"}</span>
          </SelectTrigger>
          <SelectContent className="max-h-80">
            {LAST_ACTIVE_OPTIONS.map((o) => (
              <SelectItem key={o.key} value={o.key}>{o.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={sourceGroup || "all"} onValueChange={(v) => { setSourceGroup(!v || v === "all" ? "" : v); setPage(1); }}>
          <SelectTrigger className="w-48 h-9 rounded-lg border border-[#E5E7EF] bg-white px-3 text-[12.5px] font-medium text-[#333A45] focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/12 outline-none transition-all hover:border-[#D6DAE6] [&>span]:truncate [&>span]:block [&>span]:max-w-[130px]" title={sourceGroup || "Filter by source group"}>
            <span>{sourceGroup ? sourceGroup : "Group: All"}</span>
          </SelectTrigger>
          <SelectContent className="max-h-80">
            <SelectItem value="all">Group: All</SelectItem>
            {groups.map((g) => (
              <SelectItem key={g} value={g}>{g}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-[#EAEBF1] text-left">
                {["Name", "Username", "Phone", "Last Active", "Groups"].map((h) => (
                  <th key={h} className="px-3 py-2.5 text-[11px] font-bold uppercase tracking-wide text-[#8A8FA3] bg-[#FAFBFD] whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr><td colSpan={5} className="text-center py-16"><div className="animate-spin rounded-full h-9 w-9 border-[3px] border-[#2563EB]/25 border-t-[#2563EB] mx-auto" /></td></tr>
              ) : leads.length === 0 ? (
                <tr><td colSpan={5} className="text-center py-16 text-[#A0A0B2] text-[13px]">No leads match the filters.</td></tr>
              ) : (
                leads.map((l) => {
                  const name = [l.firstName, l.lastName].filter(Boolean).join(" ");
                  return (
                    <tr
                      key={l.id}
                      onClick={() => router.push(`/admin/telegram/leads/${l.id}`)}
                      className="border-b border-[#F3F4F8] hover:bg-[#F8F9FF] cursor-pointer transition-colors"
                    >
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-2">
                          <LeadAvatar telegramUserId={l.telegramUserId} name={name} />
                          <span className="text-[13px] font-medium text-[#333A45] truncate max-w-[180px]">{name || "—"}</span>
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        {l.username ? (
                          <a
                            href={`https://t.me/${l.username}`}
                            target="_blank"
                            rel="noreferrer"
                            onClick={(e) => { e.preventDefault(); e.stopPropagation(); openTelegram({ username: l.username, userId: l.telegramUserId }); }}
                            className="text-[12.5px] text-[#1D4ED8] hover:underline font-mono"
                          >
                            @{l.username}
                          </a>
                        ) : (
                          <span className="text-[12.5px] text-[#A0A0B2]">—</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        {l.phone ? <span className="text-[12.5px] text-[#495057] font-mono">{l.phone}</span> : <span className="text-[12.5px] text-[#A0A0B2]">—</span>}
                      </td>
                      <td className="px-3 py-2.5">{PRESENCE_PILL(l.lastActive)}</td>
                      <td className="px-3 py-2.5"><span className="text-[11.5px] text-[#7A7F92] truncate max-w-[160px] block" title={l.sourceGroups || ""}>{l.sourceGroups || "—"}</span></td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        {/* Pagination */}
        <div className="px-4 py-3 border-t border-[#EAEBF1] flex items-center justify-between text-[12.5px] text-[#5A6072]">
          <span>Page {page} of {pages} · {total.toLocaleString()} leads</span>
          <div className="flex items-center gap-1.5">
            <button onClick={() => setPage(1)} disabled={page === 1} className="px-2.5 py-1 rounded border border-[#E5E7EF] disabled:opacity-40 hover:bg-[#F5F6FA]">First</button>
            <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1} className="px-2 py-1 rounded border border-[#E5E7EF] disabled:opacity-40 hover:bg-[#F5F6FA]"><ChevronLeft className="w-3.5 h-3.5" /></button>
            <span className="px-2">{page} / {pages}</span>
            <button onClick={() => setPage(p => Math.min(pages, p + 1))} disabled={page >= pages} className="px-2 py-1 rounded border border-[#E5E7EF] disabled:opacity-40 hover:bg-[#F5F6FA]"><ChevronRight className="w-3.5 h-3.5" /></button>
          </div>
        </div>
      </div>
    </div>
  );
}
