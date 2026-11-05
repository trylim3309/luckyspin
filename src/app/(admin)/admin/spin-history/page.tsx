"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { History as HistoryIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { DataTable } from "@/components/admin/DataTable";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

interface SpinHistoryItem {
  id: string;
  isWin: boolean;
  resultSource: string;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: string;
  user: {
    telegramId: string;
    username: string | null;
    firstName: string;
  };
  prize: {
    name: string;
    type: string;
    value: number;
  } | null;
}

export default function SpinHistoryPage() {
  return (
    <Suspense fallback={<div className="flex items-center justify-center h-96"><div className="animate-spin rounded-full h-12 w-12 border-4 border-[#6D41D7] border-t-transparent" /></div>}>
      <SpinHistoryContent />
    </Suspense>
  );
}

function SpinHistoryContent() {
  const searchParams = useSearchParams();
  const urlUsername = searchParams.get("search") || "";

  const [history, setHistory] = useState<SpinHistoryItem[]>([]);
  const [total, setTotal] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [search, setSearch] = useState(urlUsername);
  const [isWinFilter, setIsWinFilter] = useState<string>("all");
  const [resultSource, setResultSource] = useState<string>("all");

  useEffect(() => {
    fetchHistory();
  }, [search, isWinFilter, resultSource]);

  const fetchHistory = async () => {
    try {
      const params = new URLSearchParams();
      if (search) params.append("search", search);
      if (isWinFilter !== "all") params.append("isWin", isWinFilter);
      if (resultSource !== "all") params.append("resultSource", resultSource);

      const response = await fetch(`/api/admin/spin-history?${params}`, {
        credentials: "include",
      });
      if (response.ok) {
        const data = await response.json();
        setHistory(data.history);
        setTotal(data.total);
      }
    } catch (error) {
      console.error("Failed to fetch history:", error);
    } finally {
      setIsLoading(false);
    }
  };

  const SOURCE_COLORS: Record<string, string> = {
    RANDOM: "#64748B",
    ADMIN_CONTROL: "#F59E0B",
    FORCE_WIN: "#7C4DF1",
    FORCE_LOSE: "#C43E3E",
    USER_CONTROLLED: "#3B82F6",
  };

  const columns = [
    {
      key: "user",
      label: "User",
      render: (item: SpinHistoryItem) => (
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-full bg-[#F6F3FE] border border-[#E8DFFB] flex items-center justify-center flex-shrink-0">
            <span className="text-[12.5px] font-bold text-[#6535C8]">
              {(item.user.firstName || "?").charAt(0).toUpperCase()}
            </span>
          </div>
          <div>
            <p className="text-[13.5px] font-semibold text-[#1A1D27]">{item.user.firstName}</p>
            <p className="text-[10.5px] text-[#8A8FA3]">@{item.user.username || item.user.telegramId}</p>
          </div>
        </div>
      ),
    },
    {
      key: "prize",
      label: "Prize",
      render: (item: SpinHistoryItem) => (
        <span className={item.isWin ? "text-[13.5px] font-semibold text-[#10B981]" : "text-[13.5px] text-[#5A6072]"}>
          {item.prize?.name || "No prize"}
        </span>
      ),
    },
    { key: "value", label: "Value", nowrap: true, render: (item: SpinHistoryItem) => (
      <span className="text-[13.5px] font-bold tabular-nums text-[#6535C8]">${item.prize?.value || 0}</span>
    )},
    {
      key: "isWin",
      label: "Result",
      nowrap: true,
      render: (item: SpinHistoryItem) => (
        <span
          className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10.5px] font-bold uppercase tracking-wide"
          style={{
            background: item.isWin ? "#EAF7EF" : "#F5F6FA",
            border: `1px solid ${item.isWin ? "#C9EDD5" : "#EAEBF1"}`,
            color: item.isWin ? "#15803D" : "#5A6072",
          }}
        >
          <span className="w-1.5 h-1.5 rounded-full" style={{ background: item.isWin ? "#22C55E" : "#9AA0B2" }} />
          {item.isWin ? "Win" : "Lose"}
        </span>
      ),
    },
    {
      key: "resultSource",
      label: "Source",
      nowrap: true,
      render: (item: SpinHistoryItem) => {
        const color = SOURCE_COLORS[item.resultSource] || "#64748B";
        return (
          <span
            className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold font-mono tracking-wide"
            style={{ background: `${color}0F`, border: `1px solid ${color}2E`, color }}
          >
            {item.resultSource}
          </span>
        );
      },
    },
    {
      key: "createdAt",
      label: "Date",
      nowrap: true,
      render: (item: SpinHistoryItem) => (
        <span className="text-[12.5px] text-[#5A6072]">{new Date(item.createdAt).toLocaleString()}</span>
      ),
    },
    {
      key: "ipAddress",
      label: "IP",
      nowrap: true,
      render: (item: SpinHistoryItem) => (
        <span className="text-[12px] text-[#8A8FA3] font-mono">{item.ipAddress || "N/A"}</span>
      ),
    },
  ];

    return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[#F6F3FE] border border-[#E8DFFB] flex items-center justify-center shadow-[0_4px_14px_rgba(124,77,241,0.10)]">
            <HistoryIcon style={{ width: 20, height: 20, color: "#7C4DF1" }} />
          </div>
          <div>
            <h1 className="text-[20px] font-bold text-[#1A1D27] leading-tight">Spin History</h1>
            <p className="text-[12.5px] text-[#8A8FA3] mt-0.5">
              {urlUsername ? `Results for @${urlUsername}` : "View all spin results and outcomes"}
            </p>
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2.5 bg-white rounded-2xl p-2.5 border border-[#EAEBF1] shadow-[0_1px_3px_rgba(15,20,40,0.05)]">
        <div className="relative flex-1 min-w-[200px]">
          <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#9BA0B2]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
          <Input
            placeholder="Search by user..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-10 w-full h-9 rounded-lg border-[#E5E7EF] focus:border-[#7C4DF1] focus:ring-2 focus:ring-[#7C4DF1]/15"
          />
        </div>

        <Select value={isWinFilter} onValueChange={(val) => setIsWinFilter(val || "all")}>
          <SelectTrigger className="w-full sm:w-36 rounded-lg">
            <SelectValue placeholder="Result" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All</SelectItem>
            <SelectItem value="true">Wins</SelectItem>
            <SelectItem value="false">Loses</SelectItem>
          </SelectContent>
        </Select>

        <Select value={resultSource} onValueChange={(val) => setResultSource(val || "all")}>
          <SelectTrigger className="w-full sm:w-44 rounded-lg">
            <SelectValue placeholder="Source" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Sources</SelectItem>
            <SelectItem value="RANDOM">Random</SelectItem>
            <SelectItem value="ADMIN_CONTROL">Admin Control</SelectItem>
            <SelectItem value="FORCE_WIN">Force Win</SelectItem>
            <SelectItem value="FORCE_LOSE">Force Lose</SelectItem>
            <SelectItem value="USER_CONTROLLED">User Controlled</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center h-96">
          <div className="animate-spin rounded-full h-11 w-11 border-[3px] border-[#7C4DF1]/25 border-t-[#7C4DF1]" />
        </div>
      ) : (
        <>
          <DataTable
            data={history}
            columns={columns}
            searchable={false}
            emptyMessage="No spin history found"
          />
          <p className="text-[12.5px] text-[#8A8FA3]">Total: {total} records</p>
        </>
      )
    }
    </div>
  );
}