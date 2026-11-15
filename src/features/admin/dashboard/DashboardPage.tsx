"use client";

import { useState } from "react";
import { useAdminData } from "@/features/admin/hooks/useAdminData";
import { Badge } from "@/components/ui/badge";
import { Trophy, Users, TrendingUp, Award, Medal } from "lucide-react";

type Team = "KING88" | "SKY24" | "B88";

type AgentStat = {
  id: string;
  name: string;
  fullName?: string | null;
  role: string;
  teams: string[];
  totalCustomers: number;
};

const TEAM_COLORS: Record<Team, string> = {
  KING88: "#D4A017",
  SKY24: "#3B82F6",
  B88: "#10B981",
};

export default function DashboardPage() {
  const [selectedTeam, setSelectedTeam] = useState<string | null>(null);
  const [boardPeriod, setBoardPeriod] = useState<"today" | "yesterday" | "this" | "last">("this");
  const { data, isLoading, mutate } = useAdminData<{
    todayCustomers: number;
    weekCustomers: number;
    monthCustomers: number;
    lastMonthCustomers: number;
    teamStats: Record<string, number>;
    agentStats: AgentStat[];
    lastMonthAgentStats: AgentStat[];
    todayAgentStats: AgentStat[];
    yesterdayAgentStats: AgentStat[];
    agentAllTime: Record<string, number>;
    userTeams: string[];
    isRestricted: boolean;
    canViewAllTeams: boolean;
  }>(`/api/admin/dashboard${selectedTeam ? `?team=${selectedTeam}` : ""}`);

  const handleTeamClick = (team: string) => {
    if (selectedTeam === team) {
      setSelectedTeam(null);
    } else {
      setSelectedTeam(team);
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-[400px]">
        <div className="flex flex-col items-center gap-4">
          <div className="animate-spin rounded-full h-10 w-10 border-[3px] border-[#6D41D7] border-t-transparent" />
          <p className="text-[14px] text-[#6B7280]">Loading dashboard...</p>
        </div>
      </div>
    );
  }

  const safeData = {
    todayCustomers: data?.todayCustomers || 0,
    weekCustomers: data?.weekCustomers || 0,
    monthCustomers: data?.monthCustomers || 0,
    lastMonthCustomers: data?.lastMonthCustomers || 0,
    teamStats: data?.teamStats || { KING88: 0, SKY24: 0, B88: 0 },
    agentStats: data?.agentStats || [],
    lastMonthAgentStats: data?.lastMonthAgentStats || [],
    todayAgentStats: data?.todayAgentStats || [],
    yesterdayAgentStats: data?.yesterdayAgentStats || [],
    agentAllTime: data?.agentAllTime || {},
    userTeams: data?.userTeams || ["KING88"],
    isRestricted: data?.isRestricted || false,
    canViewAllTeams: data?.canViewAllTeams || false,
  };

  const leaderboard =
    boardPeriod === "today"
      ? safeData.todayAgentStats
      : boardPeriod === "yesterday"
        ? safeData.yesterdayAgentStats
        : boardPeriod === "last"
          ? safeData.lastMonthAgentStats
          : safeData.agentStats;
  const boardSubtitle =
    boardPeriod === "today"
      ? "Since midnight (ICT)"
      : boardPeriod === "yesterday"
        ? "Yesterday's final tally"
        : boardPeriod === "last"
          ? "Last month's final ranking"
          : "Ranked by total customers";

  return (
    <div className="space-y-6">
      {/* Summary Cards — one row at every width (compact on mobile), original card style */}
      <div className="grid grid-cols-4 gap-2 sm:gap-3.5 lg:gap-5">
        <div className="bg-white rounded-xl border border-[#E2E8F0] p-3 sm:p-5 shadow-sm hover:border-[#E0D5FB] hover:shadow-[0_6px_20px_-8px_rgba(124,77,241,0.15)] hover:-translate-y-0.5 transition-all">
          <div className="flex items-center gap-2 sm:gap-3">
            <div className="w-9 h-9 sm:w-12 sm:h-12 rounded-xl bg-[#F6F3FE] border border-[#E8DFFB] flex items-center justify-center flex-shrink-0">
              <Users className="w-5 h-5 sm:w-6 sm:h-6 text-[#7C4DF1]" />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] sm:text-[12px] text-[#6B7280] font-medium whitespace-nowrap">Today</p>
              <p className="text-[19px] sm:text-[24px] font-bold text-[#1A1D27] tabular-nums tracking-tight">
                {safeData.todayCustomers}
              </p>
            </div>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-[#E2E8F0] p-3 sm:p-5 shadow-sm hover:border-[#E0D5FB] hover:shadow-[0_6px_20px_-8px_rgba(124,77,241,0.15)] hover:-translate-y-0.5 transition-all">
          <div className="flex items-center gap-2 sm:gap-3">
            <div className="w-9 h-9 sm:w-12 sm:h-12 rounded-xl bg-[#EFF5FF] border border-[#DBEAFE] flex items-center justify-center flex-shrink-0">
              <TrendingUp className="w-5 h-5 sm:w-6 sm:h-6 text-[#3B82F6]" />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] sm:text-[12px] text-[#6B7280] font-medium whitespace-nowrap">This Week</p>
              <p className="text-[19px] sm:text-[24px] font-bold text-[#1A1D27] tabular-nums tracking-tight">
                {safeData.weekCustomers}
              </p>
            </div>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-[#E2E8F0] p-3 sm:p-5 shadow-sm hover:border-[#E0D5FB] hover:shadow-[0_6px_20px_-8px_rgba(124,77,241,0.15)] hover:-translate-y-0.5 transition-all">
          <div className="flex items-center gap-2 sm:gap-3">
            <div className="w-9 h-9 sm:w-12 sm:h-12 rounded-xl bg-[#F0FDF4] border border-[#DCFCE7] flex items-center justify-center flex-shrink-0">
              <Award className="w-5 h-5 sm:w-6 sm:h-6 text-[#16A34A]" />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] sm:text-[12px] text-[#6B7280] font-medium whitespace-nowrap">This Month</p>
              <p className="text-[19px] sm:text-[24px] font-bold text-[#1A1D27] tabular-nums tracking-tight">
                {safeData.monthCustomers}
              </p>
            </div>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-[#E2E8F0] p-3 sm:p-5 shadow-sm hover:border-[#E0D5FB] hover:shadow-[0_6px_20px_-8px_rgba(124,77,241,0.15)] hover:-translate-y-0.5 transition-all">
          <div className="flex items-center gap-2 sm:gap-3">
            <div className="w-9 h-9 sm:w-12 sm:h-12 rounded-xl bg-[#FFF7ED] border border-[#FFEDD5] flex items-center justify-center flex-shrink-0">
              <Trophy className="w-5 h-5 sm:w-6 sm:h-6 text-[#EA580C]" />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] sm:text-[12px] text-[#6B7280] font-medium whitespace-nowrap">Last Month</p>
              <p className="text-[19px] sm:text-[24px] font-bold text-[#1A1D27] tabular-nums tracking-tight">
                {safeData.lastMonthCustomers}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Team Stats - only for Admin/SUPER_ADMIN/MANAGER/TEAM_LEADER who can view all teams */}
      {safeData.canViewAllTeams && (
        <div className="bg-white rounded-xl border border-[#E2E8F0] p-5 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-[16px] font-semibold text-[#495057]">By Team</h2>
            {selectedTeam && (
              <button
                onClick={() => setSelectedTeam(null)}
                className="text-[12px] text-[#6D41D7] hover:text-[#5a35c6] font-medium"
              >
                Clear filter
              </button>
            )}
          </div>
          <div className="grid grid-cols-3 gap-4">
            {(["KING88", "SKY24", "B88"] as Team[]).map((team) => (
              <button
                key={team}
                onClick={() => handleTeamClick(team)}
                className={`text-center p-4 rounded-xl transition-all ${
                  selectedTeam === team
                    ? "ring-2 ring-[#6D41D7] bg-[#F8F9FA]"
                    : "bg-[#F8F9FA] hover:bg-[#F0F1F3]"
                }`}
              >
                <Badge
                  className="text-xs font-bold mb-2"
                  style={{ backgroundColor: TEAM_COLORS[team], color: "#fff" }}
                >
                  {team}
                </Badge>
                <p className="text-[28px] font-bold text-[#212529] tabular-nums">{safeData.teamStats[team] || 0}</p>
                <p className="text-[12px] text-[#6B7280]">customers</p>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Agent Leaderboard */}
      <div className="bg-white rounded-2xl border border-[#EAEBF1] overflow-hidden shadow-[0_1px_2px_rgba(15,20,40,0.04)]">
        <div className="px-5 py-4 border-b border-[#EAEBF1] flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#F6F3FE] border border-[#E8DFFB] flex items-center justify-center">
              <Medal className="w-4.5 h-4.5" style={{ width: 18, height: 18, color: "#7C4DF1" }} />
            </div>
            <div>
              <h2 className="text-[15px] font-semibold text-[#1A1D27] leading-tight">Sales Agent Leaderboard</h2>
              <p className="text-[11px] text-[#8A8FA3] mt-0.5">{boardSubtitle}</p>
            </div>
            {selectedTeam && (
              <Badge
                style={{
                  backgroundColor: `${TEAM_COLORS[selectedTeam as Team]}12`,
                  color: TEAM_COLORS[selectedTeam as Team],
                  border: `1px solid ${TEAM_COLORS[selectedTeam as Team]}2E`,
                }}
              >
                {selectedTeam}
              </Badge>
            )}
          </div>
          {/* Period tabs */}
          <div className="flex items-center gap-0.5 rounded-xl bg-[#F3F4F8] border border-[#EAEBF1] p-0.5">
            {([
              { key: "today" as const, label: "Today" },
              { key: "yesterday" as const, label: "Yesterday" },
              { key: "this" as const, label: "This Month" },
              { key: "last" as const, label: "Last Month" },
            ]).map(tab => (
              <button
                key={tab.key}
                onClick={() => setBoardPeriod(tab.key)}
                className={`px-3.5 py-1.5 rounded-[10px] text-[12.5px] font-medium transition-all ${
                  boardPeriod === tab.key
                    ? "bg-white text-[#6535C8] shadow-[0_1px_2px_rgba(15,20,40,0.08)]"
                    : "text-[#5A6072] hover:text-[#1A1D27]"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
        <div className="p-4">
          {/* Total strip — Today tab only */}
          {boardPeriod === "today" && (
            <div className="flex items-center justify-between px-4 py-2.5 mb-3 rounded-xl bg-[#F6F3FE] border border-[#E8DFFB]">
              <span className="text-[12px] font-medium text-[#5A6072]">Total customers today</span>
              <span className="text-[16px] font-bold tabular-nums text-[#6535C8]">
                {safeData.todayCustomers}
              </span>
            </div>
          )}
          {leaderboard.length > 0 ? (
            <div className="space-y-2.5">
              {leaderboard.map((agent, index) => {
                const maxCount = Math.max(...leaderboard.map(a => a.totalCustomers), 1);
                const rankStyles = [
                  { bg: "linear-gradient(135deg, #FFC94A 0%, #FFDf7E 100%)", tint: "#FFB90F" },
                  { bg: "linear-gradient(135deg, #C7CCDA 0%, #DDE1EA 100%)", tint: "#9AA0B2" },
                  { bg: "linear-gradient(135deg, #DDA15E 0%, #EDBE8E 100%)", tint: "#B77A2C" },
                ];
                const rank = rankStyles[index];
                return (
                  <div
                    key={agent.id}
                    className="group flex items-center gap-3.5 px-4 py-3 rounded-xl border border-[#EFF1F5] bg-white hover:border-[#E0D5FB] hover:shadow-[0_6px_20px_-8px_rgba(124,77,241,0.18)] transition-all"
                  >
                    {/* Rank chip */}
                    <div
                      className="w-9 h-9 rounded-[10px] flex items-center justify-center flex-shrink-0 transition-transform group-hover:scale-105"
                      style={{
                        background:
                          index === 0 ? rank!.bg :
                          index === 1 ? rank!.bg :
                          index === 2 ? rank!.bg :
                          "#F3F4F8",
                        color: index < 3 ? "transparent" : "#5A6072",
                      }}
                    >
                      {index === 0 ? (
                        <Medal className="w-4.5 h-4.5" style={{ width: 18, height: 18, color: "#B8860B" }} />
                      ) : index === 1 ? (
                        <Medal className="w-4.5 h-4.5" style={{ width: 18, height: 18, color: "#808080" }} />
                      ) : index === 2 ? (
                        <Medal className="w-4.5 h-4.5" style={{ width: 18, height: 18, color: "#8B4513" }} />
                      ) : (
                        <span className="text-[13px] font-bold">{index + 1}</span>
                      )}
                    </div>

                    {/* Identity */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap min-w-0">
                        <p className="text-[13.5px] font-semibold text-[#1A1D27] truncate max-w-full">
                          {agent.fullName || agent.name}
                        </p>
                        <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-[#F3F4F8] border border-[#EAEBF1] text-[#5A6072] font-medium uppercase tracking-wide">
                          {agent.role}
                        </span>
                        <div className="flex gap-1">
                          {agent.teams.map((t) => {
                            const color = TEAM_COLORS[t as Team] || "#6B7280";
                            return (
                              <span
                                key={t}
                                className="text-[9.5px] px-1.5 py-[1.5px] rounded-md font-bold"
                                style={{
                                  backgroundColor: `${color}12`,
                                  border: `1px solid ${color}2E`,
                                  color,
                                }}
                              >
                                {t}
                              </span>
                            );
                          })}
                        </div>
                      </div>
                      {/* relative volume bar */}
                      <div className="h-1 rounded-full bg-[#F3F4F8] mt-2 max-w-[260px] overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{
                            width: `${Math.max((agent.totalCustomers / maxCount) * 100, 2)}%`,
                            background: index === 0
                              ? "linear-gradient(90deg, #FFD54F, #FFB90F)"
                              : "linear-gradient(90deg, #9B7CF4, #7C4DF1)",
                          }}
                        />
                      </div>
                    </div>

                    {/* Count */}
                    <div className="text-right flex-shrink-0">
                      <span className="text-[19px] font-bold tabular-nums text-[#6535C8]">{agent.totalCustomers}</span>
                      <p className="text-[10.5px] text-[#8A8FA3] leading-tight">
                        {boardPeriod === "today"
                          ? "today"
                          : boardPeriod === "yesterday"
                            ? "yesterday"
                            : "customers"}
                      </p>
                      {boardPeriod === "today" && (
                        <p className="text-[10px] text-[#8A8FA3] mt-0.5">
                          <span className="font-semibold text-[#6535C8] tabular-nums">
                            {safeData.agentAllTime[agent.id] ?? 0}
                          </span>{" "}
                          total
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <div className="w-14 h-14 rounded-2xl bg-[#F6F3FE] border border-[#E8DFFB] flex items-center justify-center mb-4">
                <Users style={{ width: 24, height: 24, color: "#B9A6F3" }} />
              </div>
              <p className="text-[13.5px] font-medium text-[#5A6072]">No customer data yet</p>
              <p className="text-[12px] text-[#A0A4B6] mt-1">Customer stats will appear here</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
