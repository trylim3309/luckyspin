"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { Spreadsheet, Column } from "@/features/admin/Spreadsheet";
import { Users, RefreshCw } from "lucide-react";

interface TelegramLead {
  id: string;
  telegramUserId: string;
  firstName: string | null;
  lastName: string | null;
  username: string | null;
  phone: string | null;
  status: string;
  createdAt: string;
  updatedAt: string;
}

const LEAD_STATUSES = [
  { key: "new", label: "New", color: "#3B82F6", soft: "rgba(59,130,246,0.08)", text: "#1D4ED8" },
  { key: "contacted", label: "Contacted", color: "#F97316", soft: "rgba(249,115,22,0.08)", text: "#C2410C" },
  { key: "interested", label: "Interested", color: "#F59E0B", soft: "rgba(245,158,11,0.08)", text: "#B45309" },
  { key: "follow_up", label: "Follow Up", color: "#8B5CF6", soft: "rgba(139,92,246,0.08)", text: "#6D28D9" },
  { key: "customer", label: "Customer", color: "#10B981", soft: "rgba(16,185,129,0.08)", text: "#047857" },
  { key: "not_interested", label: "Not Interested", color: "#6B7280", soft: "rgba(107,114,128,0.08)", text: "#4B5563" },
  { key: "blocked", label: "Blocked", color: "#EF4444", soft: "rgba(239,68,68,0.08)", text: "#B91C1C" },
  { key: "archived", label: "Archived", color: "#9CA3AF", soft: "rgba(156,163,175,0.08)", text: "#6B7280" },
] as const;

const STATUS_META: Record<string, (typeof LEAD_STATUSES)[number]> = Object.fromEntries(
  LEAD_STATUSES.map((s) => [s.key, s])
);

const displayStatus = (s: string) =>
  LEAD_STATUSES.find((x) => x.key === s)?.label ?? s;

export default function TelegramLeadsPage() {
  const [leads, setLeads] = useState<TelegramLead[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");

  // Fetch all leads once; filtering is done client-side
  const fetchData = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetch("/api/admin/telegram/leads", { credentials: "include" });
      const data = await res.json();
      setLeads(data.leads || []);
    } catch (e) {
      console.error(e);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const displayLeads = useMemo(() => {
    let visible = statusFilter === "all" ? leads : leads.filter((l) => l.status === statusFilter);
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      visible = visible.filter((l) =>
        [l.firstName, l.lastName, l.username, l.phone, l.telegramUserId].some((v) =>
          v?.toLowerCase().includes(q)
        )
      );
    }
    return visible;
  }, [leads, statusFilter, searchQuery]);

  const statusCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const s of LEAD_STATUSES) counts[s.key] = 0;
    for (const l of leads) counts[l.status] = (counts[l.status] ?? 0) + 1;
    return counts;
  }, [leads]);

  // Spreadsheet columns (read-only data — no editable columns)
  const columns: Column<TelegramLead>[] = [
    {
      key: "firstName",
      label: "Name",
      width: 200,
      render: (_value, row) => {
        const name = [row.firstName, row.lastName].filter(Boolean).join(" ");
        if (!name) return <span className="text-[13px] text-[#A0A0B2] italic">—</span>;
        return (
          <div className="flex items-center gap-2">
            <div
              className="w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-semibold text-white flex-shrink-0"
              style={{ background: "linear-gradient(135deg, #6D41D7, #8B5CF6)" }}
            >
              {name.charAt(0).toUpperCase()}
            </div>
            <span className="text-[13px] font-medium text-[#495057] truncate">{name}</span>
          </div>
        );
      },
    },
    {
      key: "username",
      label: "Username",
      width: 150,
      render: (value) => {
        const u = String(value ?? "");
        if (!u) return <span className="text-[13px] text-[#A0A0B2] italic">—</span>;
        return (
          <a
            href={`https://t.me/${u}`}
            target="_blank"
            rel="noreferrer"
            className="text-[13px] text-[#6D41D7] hover:underline font-mono truncate"
          >
            @{u}
          </a>
        );
      },
    },
    {
      key: "phone",
      label: "Phone",
      width: 150,
      render: (value) => {
        const p = String(value ?? "");
        if (!p) return <span className="text-[13px] text-[#A0A0B2] italic">—</span>;
        return <span className="text-[13px] text-[#495057] font-mono">{p}</span>;
      },
    },
    {
      key: "status",
      label: "Status",
      width: 140,
      render: (value) => {
        const meta = STATUS_META[String(value ?? "")];
        if (!meta) return <span className="text-[13px] text-[#A0A0B2]">{String(value ?? "")}</span>;
        return (
          <span
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold"
            style={{ background: meta.soft, color: meta.text }}
          >
            <span className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ background: meta.color }} />
            {meta.label}
          </span>
        );
      },
    },
    {
      key: "createdAt",
      label: "Created",
      width: 110,
      render: (value) => (
        <span className="text-[12px] text-[#6B7280]">
          {value
            ? new Date(value as string).toLocaleDateString(undefined, {
                year: "numeric",
                month: "short",
                day: "numeric",
              })
            : "-"}
        </span>
      ),
    },
  ];

  const noOp = async () => {};

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-[#6D41D7] to-[#8B5CF6] flex items-center justify-center shadow-[0_6px_16px_rgba(109,65,215,0.28)]">
            <Users className="w-5 h-5 text-white" />
          </div>
          <div>
            <h1 className="text-[22px] font-bold text-[#212529]">Telegram Leads</h1>
            <p className="text-[14px] text-[#6B7280] mt-0.5">
              Leads imported from the Telegram CRM {searchQuery && ""}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => fetchData()}
            disabled={isLoading}
            className="flex items-center gap-2 px-4 py-2 bg-white border border-[#E2E8F0] rounded-lg text-[13px] font-medium text-[#495057] hover:bg-[#F8F9FA] transition-all disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {/* Total */}
        <button
          onClick={() => setStatusFilter("all")}
          className={`text-left p-4 bg-white rounded-xl border shadow-sm transition-all hover:shadow-md ${
            statusFilter === "all" ? "border-[#6D41D7] ring-2 ring-[#6D41D7]/15" : "border-[#E2E8F0]"
          }`}
        >
          <div className="flex items-center justify-between">
            <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-[#6D41D7] to-[#8B5CF6] flex items-center justify-center">
              <Users className="text-white" style={{ width: "18px", height: "18px" }} />
            </div>
            <span className="text-[22px] font-bold text-[#212529]">{leads.length}</span>
          </div>
          <p className="mt-2 text-[12px] font-medium text-[#6B7280]">Total Leads</p>
        </button>

        {LEAD_STATUSES.slice(0, 3).map((s) => (
          <button
            key={s.key}
            onClick={() => setStatusFilter(s.key)}
            className={`text-left p-4 bg-white rounded-xl border shadow-sm transition-all hover:shadow-md ${
              statusFilter === s.key ? "border-[#6D41D7] ring-2 ring-[#6D41D7]/15" : "border-[#E2E8F0]"
            }`}
          >
            <div className="flex items-center justify-between">
              <div className="w-9 h-9 rounded-lg flex items-center justify-center" style={{ background: s.soft }}>
                <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ background: s.color }} />
              </div>
              <span className="text-[22px] font-bold text-[#212529]">{statusCounts[s.key] ?? 0}</span>
            </div>
            <p className="mt-2 text-[12px] font-medium text-[#6B7280]">{s.label}</p>
          </button>
        ))}
      </div>

      {/* Leads Table */}
      <div className="bg-white rounded-xl border border-[#E2E8F0] overflow-hidden shadow-sm">
        {/* Card header */}
        <div className="px-5 py-4 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-[14px] font-semibold text-[#495057]">Leads Directory</h2>
            <p className="text-[12px] text-[#6B7280]">Search by name, username or phone</p>
          </div>

          {/* Status tabs */}
          <div className="flex items-center flex-wrap gap-1 bg-[#F4F5F7] rounded-lg p-1 max-w-full">
            {statusFilter !== "all" && (
              <button
                onClick={() => setStatusFilter("all")}
                className="flex items-center gap-1 px-3 py-1.5 rounded-md text-[12.5px] font-medium text-[#6B7280] hover:text-[#495057] whitespace-nowrap"
              >
                × Status: {displayStatus(statusFilter)}
              </button>
            )}
            {LEAD_STATUSES.filter((s) => s.key === statusFilter).map((s) => (
              <button
                key={s.key}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-[12.5px] font-medium bg-white text-[#6D41D7] shadow-sm whitespace-nowrap"
              >
                {s.label}
                <span className="text-[10.5px] px-1.5 py-0.5 rounded-full font-semibold bg-[#F0EAFE] text-[#6D41D7]">
                  {statusCounts[s.key] ?? 0}
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* Table body */}
        <div className="p-4">
          <Spreadsheet
            data={displayLeads}
            columns={columns}
            onUpdate={noOp}
            onAdd={noOp}
            onDelete={noOp}
            search={searchQuery}
            onSearch={setSearchQuery}
            searchPlaceholder="Search name, username, phone..."
            isLoading={isLoading}
            emptyMessage="No leads found."
          />
        </div>
      </div>
    </div>
  );
}
