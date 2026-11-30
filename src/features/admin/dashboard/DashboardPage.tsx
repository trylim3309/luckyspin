"use client";

import { useEffect, useState } from "react";
import { useAdminData } from "@/features/admin/hooks/useAdminData";
import { useLanguage } from "@/i18n/LanguageProvider";
import { Badge } from "@/components/ui/badge";
import { Trophy, Users, TrendingUp, Award, Medal, ArrowUpRight, ArrowDownRight, UserPlus, UserCheck } from "lucide-react";
import PodiumCard from "@/features/admin/dashboard/PodiumCard";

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
  const { locale } = useLanguage();
  const totalLabel = locale === "kh" ? "សរុប" : "total";
  const [selectedTeam, setSelectedTeam] = useState<string | null>(null);
  const [boardPeriod, setBoardPeriod] = useState<"today" | "yesterday" | "this" | "last">("this");
  const [teamPeriod, setTeamPeriod] = useState<"this" | "last">("this");
  const [sectionPermissions, setSectionPermissions] = useState<{
    customers: boolean;
    byTeam: boolean;
  }>({ customers: true, byTeam: true });

  // Section visibility by role permissions (set them on the Roles page /
  // account permissions): "customers" gates the Customers cards, "team"
  // gates By Team. SUPER_ADMIN and accounts without permission restrictions
  // see everything.
  useEffect(() => {
    fetch("/api/admin/me", { credentials: "include" })
      .then((res) => res.json())
      .then((data) => {
        const a = data?.admin;
        const unrestricted =
          a?.role === "SUPER_ADMIN" || !a?.permissions || a.permissions.length === 0;
        setSectionPermissions({
          customers: unrestricted || a.permissions.includes("customers"),
          byTeam: unrestricted || a.permissions.includes("team"),
        });
      })
      .catch(() => {});
  }, []);
  const { data, isLoading, mutate } = useAdminData<{
    todayCustomers: number;
    weekCustomers: number;
    monthCustomers: number;
    lastMonthCustomers: number;
    teamStats: Record<string, number>;
    teamStatsLastMonth: Record<string, number>;
    agentStats: AgentStat[];
    lastMonthAgentStats: AgentStat[];
    todayAgentStats: AgentStat[];
    yesterdayAgentStats: AgentStat[];
    agentAllTime: Record<string, number>;
    totalCustomersAllTime: number;
    oldCustomerStats: { today: number; thisWeek: number; thisMonth: number; lastMonth: number };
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
          <div className="animate-spin rounded-full h-10 w-10 border-[3px] border-[#1D4ED8] border-t-transparent" />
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
    teamStatsLastMonth: data?.teamStatsLastMonth || { KING88: 0, SKY24: 0, B88: 0 },
    agentStats: data?.agentStats || [],
    lastMonthAgentStats: data?.lastMonthAgentStats || [],
    todayAgentStats: data?.todayAgentStats || [],
    yesterdayAgentStats: data?.yesterdayAgentStats || [],
    agentAllTime: data?.agentAllTime || {},
    userTeams: data?.userTeams || ["KING88"],
    isRestricted: data?.isRestricted || false,
    canViewAllTeams: data?.canViewAllTeams || false,
    totalCustomersAllTime: data?.totalCustomersAllTime || 0,
    // Old Customers panel: playing counts (result លេងធម្មតា / លេងវិញ) by window
    oldCustomerStats: data?.oldCustomerStats || { today: 0, thisWeek: 0, thisMonth: 0, lastMonth: 0 },
  };

  const allTimeTotal = Object.values(safeData.agentAllTime).reduce((s, v) => s + v, 0) || safeData.totalCustomersAllTime;
  const oldByPeriod = [
    { key: "today" as const, value: safeData.oldCustomerStats.today },
    { key: "week" as const, value: safeData.oldCustomerStats.thisWeek },
    { key: "month" as const, value: safeData.oldCustomerStats.thisMonth },
    { key: "last" as const, value: safeData.oldCustomerStats.lastMonth },
  ];
  const newByPeriod = [
    { key: "today" as const, value: safeData.todayCustomers },
    { key: "week" as const, value: safeData.weekCustomers },
    { key: "month" as const, value: safeData.monthCustomers },
    { key: "last" as const, value: safeData.lastMonthCustomers },
  ];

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
    <div className="space-y-2.5">
      {/* Customers — New (left) / Old (right) modern panels (perm: customers) */}
      {sectionPermissions.customers && (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 sm:gap-4">
        {([
          {
            title: "New Customers",
            subtitle: "Recently joined customers",
            Icon: UserPlus,
            headerBg: "linear-gradient(135deg, #008CFF 0%, #0066EE 55%, #0045D8 100%)",
            bodyBg: "#F2F7FF",
            isOld: false as const,
          },
          {
            title: "Old Customers",
            subtitle: "Existing & returning customers",
            Icon: Users,
            headerBg: "linear-gradient(135deg, #803BFF 0%, #6332DF 55%, #4820BE 100%)",
            bodyBg: "#FAF7FF",
            isOld: true as const,
          },
        ]).map(panel => {
          const periodCards = [
            {
              label: "Today",
              value: panel.isOld ? oldByPeriod[0].value : newByPeriod[0].value,
              Icon: Users,
              color: "#0066FF",
            },
            {
              label: "This Week",
              value: panel.isOld ? oldByPeriod[1].value : newByPeriod[1].value,
              Icon: TrendingUp,
              color: "#3478FF",
            },
            {
              label: "This Month",
              value: panel.isOld ? oldByPeriod[2].value : newByPeriod[2].value,
              Icon: Award,
              color: "#00B982",
              delta: panel.isOld
                ? oldByPeriod[3].value > 0
                  ? Math.round(((oldByPeriod[2].value - oldByPeriod[3].value) / oldByPeriod[3].value) * 100)
                  : null
                : safeData.lastMonthCustomers > 0
                  ? Math.round(
                      ((safeData.monthCustomers - safeData.lastMonthCustomers) /
                        safeData.lastMonthCustomers) *
                        100
                    )
                  : null,
            },
            {
              label: "Last Month",
              value: panel.isOld ? oldByPeriod[3].value : newByPeriod[3].value,
              Icon: Trophy,
              color: "#FF7518",
            },
          ];
          return (
            <div
              key={panel.title}
              className="relative bg-white rounded-2xl border border-[#EAEBF1] shadow-[0_1px_2px_rgba(15,20,40,0.04)] overflow-hidden flex flex-col min-w-0"
            >
              {/* Gradient header with decorative light */}
              <div
                className="relative px-4 pt-3.5 pb-7 sm:px-5 sm:pt-4 sm:pb-8 text-white overflow-hidden"
                style={{ background: panel.headerBg }}
              >
                <div className="absolute -right-5 -top-9 w-32 h-32 sm:w-40 sm:h-40 rounded-full pointer-events-none" style={{ background: "rgba(255,255,255,0.12)" }} />
                <div className="absolute right-14 -top-12 w-24 h-24 sm:w-28 sm:h-28 rounded-full pointer-events-none" style={{ background: "rgba(255,255,255,0.07)" }} />
                <div className="absolute -left-6 bottom-0 w-24 h-16 rounded-full pointer-events-none" style={{ background: "rgba(255,255,255,0.05)" }} />
                <div className="relative flex items-center gap-2.5 sm:gap-3">
                  <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl flex items-center justify-center shrink-0" style={{ background: "rgba(255,255,255,0.20)" }}>
                    <panel.Icon style={{ width: 18, height: 18 }} className="sm:scale-125" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-[15px] sm:text-[17px] font-bold leading-tight">{panel.title}</h3>
                    <p className="text-[10px] sm:text-[12px] text-white/70 leading-tight">{panel.subtitle}</p>
                  </div>
                </div>
              </div>
              {/* Body: tinted, overlapping the header slightly */}
              <div className="relative -mt-4 px-2 sm:px-2.5 pb-2.5 sm:pb-3 min-w-0">
                <div
                  className="rounded-[14px] sm:rounded-2xl p-2 sm:p-3"
                  style={{ background: panel.bodyBg }}
                >
                  <div className="grid grid-cols-2 gap-2 sm:gap-3">
                    {periodCards.map(({ label, value, Icon, color, delta }) => (
                      <div
                        key={label}
                        className="bg-white rounded-[14px] sm:rounded-xl px-3 py-2.5 sm:px-4 sm:py-3.5 border border-white/85 shadow-[0_8px_24px_rgba(30,64,175,0.07)] min-h-[76px] sm:min-h-[96px] flex flex-col justify-between transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_14px_28px_-10px_rgba(30,64,175,0.16)]"
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <Icon style={{ color }} className="w-3.5 h-3.5 sm:w-4 sm:h-4 flex-shrink-0" />
                          <p className="text-[10px] sm:text-[12px] font-semibold text-[#7A7F92] whitespace-nowrap">{label}</p>
                        </div>
                        <div className="flex items-end justify-between gap-1 mt-1 sm:mt-1.5">
                          <p className="text-[20px] sm:text-[26px] leading-none font-bold tracking-tight text-[#12141C] tabular-nums">
                            {value}
                          </p>
                          {typeof delta === "number" && (
                            <span
                              className={`flex items-center gap-0.5 text-[9px] sm:text-[10.5px] font-semibold pl-1 pr-1.5 py-0.5 rounded-full ${
                                delta >= 0 ? "bg-[#E3FAEF] text-[#009B65]" : "bg-[#FEF2F2] text-[#DC2626]"
                              }`}
                            >
                              {delta >= 0 ? <ArrowUpRight className="w-2.5 h-2.5 sm:w-3 sm:h-3" /> : <ArrowDownRight className="w-2.5 h-2.5 sm:w-3 sm:h-3" />}
                              {Math.abs(delta)}%
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
      )}

      {/* Team Stats - only for Admin/SUPER_ADMIN/MANAGER/TEAM_LEADER who can view all teams (perm: team) */}
      {safeData.canViewAllTeams && sectionPermissions.byTeam && (
        <div className="bg-white rounded-2xl border border-[#EAEBF1] shadow-[0_1px_2px_rgba(15,20,40,0.04)] p-4 sm:p-5">
          <div className="flex items-center justify-between mb-2.5 flex-wrap gap-2">
            <div className="flex items-center gap-3">
              <h2 className="text-[15px] font-semibold text-[#1A1D27]">By Team</h2>
              {selectedTeam && (
                <button
                  onClick={() => setSelectedTeam(null)}
                  className="text-[12px] text-[#1D4ED8] hover:text-[#2563EB] font-medium"
                >
                  Clear filter
                </button>
              )}
            </div>
            {/* Period tabs: This Month / Last Month */}
            <div className="flex items-center gap-0.5 rounded-xl bg-[#F3F4F8] border border-[#EAEBF1] p-0.5">
              {([{ key: "this" as const, label: "This Month" }, { key: "last" as const, label: "Last Month" }]).map(tab => (
                <button
                  key={tab.key}
                  onClick={() => setTeamPeriod(tab.key)}
                  className={`px-3.5 py-1.5 rounded-[10px] text-[12.5px] font-medium transition-all ${
                    teamPeriod === tab.key
                      ? "bg-white text-[#2563EB] shadow-[0_1px_2px_rgba(15,20,40,0.08)]"
                      : "text-[#5A6072] hover:text-[#1A1D27]"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2 sm:gap-4">
            {(["KING88", "SKY24", "B88"] as Team[]).map((team) => {
              const color = TEAM_COLORS[team];
              const teamStats = teamPeriod === "this" ? safeData.teamStats : safeData.teamStatsLastMonth;
              const count = teamStats[team] || 0;
              const totalTeams =
                (teamStats.KING88 || 0) +
                (teamStats.SKY24 || 0) +
                (teamStats.B88 || 0);
              const share = totalTeams > 0 ? (count / totalTeams) * 100 : 0;
              const isActive = selectedTeam === team;
              return (
                <button
                  key={team}
                  onClick={() => handleTeamClick(team)}
                  className="relative overflow-hidden text-left p-2 sm:p-4 rounded-[12px] sm:rounded-[16px] border border-[#EDEEF3] bg-white shadow-[0_1px_2px_rgba(15,20,40,0.04)] transition-all duration-300 hover:-translate-y-1 hover:border-[#E2D9FA] hover:shadow-[0_18px_36px_-14px_rgba(15,20,40,0.14)]"
                  style={
                    isActive
                      ? { borderColor: "transparent", boxShadow: `0 0 0 2px ${color}` }
                      : undefined
                  }
                >
                  {/* subtle accent wash */}
                  <div
                    className="absolute inset-x-0 top-0 h-10 sm:h-12 pointer-events-none"
                    style={{
                      background: `linear-gradient(180deg, ${color}0D 0%, rgba(255,255,255,0) 100%)`,
                    }}
                  />
                  <div className="relative">
                    <div className="flex items-center justify-between mb-1.5 sm:mb-3">
                      <span
                        className="text-[9px] sm:text-[10.5px] font-bold px-1.5 sm:px-2 py-0.5 rounded-full whitespace-nowrap"
                        style={{ backgroundColor: color, color: "#fff" }}
                      >
                        {team}
                      </span>
                      <span className="hidden sm:inline text-[11px] font-semibold text-[#8A8FA3] tabular-nums">
                        {Math.round(share)}%
                      </span>
                    </div>
                    <p className="text-[18px] sm:text-[26px] font-bold tracking-tight text-[#12141C] tabular-nums leading-none">
                      {count}
                    </p>
                    <p className="text-[9px] sm:text-[11px] text-[#7A7F92] mt-0.5 sm:mt-1">customers</p>
                    {/* share bar */}
                    <div className="h-1 rounded-full bg-[#F3F4F8] mt-2.5 overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${Math.max(share, 2)}%`,
                          background: `linear-gradient(90deg, ${color}B3, ${color})`,
                        }}
                      />
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Agent Leaderboard */}
      <div className="bg-white rounded-2xl border border-[#EAEBF1] overflow-hidden shadow-[0_1px_2px_rgba(15,20,40,0.04)]">
        <div className="px-5 py-4 border-b border-[#EAEBF1] flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#EFF6FF] border border-[#DBEAFE] flex items-center justify-center">
              <Medal className="w-4.5 h-4.5" style={{ width: 18, height: 18, color: "#2563EB" }} />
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
          {(boardPeriod === "today" || boardPeriod === "yesterday") && (
            <div className="flex items-center justify-between px-4 py-2.5 mb-3 rounded-xl bg-[#EFF6FF] border border-[#DBEAFE]">
              <span className="text-[12px] font-medium text-[#5A6072]">
                {boardPeriod === "today" ? "Total customers today" : "Total customers yesterday"}
              </span>
              <span className="text-[16px] font-bold tabular-nums text-[#6535C8]">
                {boardPeriod === "today"
                  ? safeData.todayCustomers
                  : safeData.yesterdayAgentStats.reduce((s, a) => s + a.totalCustomers, 0)}
              </span>
            </div>
          )}
          {/* Podium — top 3 of the active period (2nd, 1st, 3rd), artwork per leaderboard.png (see PodiumCard.tsx) */}
          {leaderboard.length > 0 && (() => {
            const [first, second, third] = leaderboard;
            const spots = [
              second ? { rank: 2 as const, agent: second } : null,
              first ? { rank: 1 as const, agent: first } : null,
              third ? { rank: 3 as const, agent: third } : null,
            ].filter(Boolean) as { rank: 1 | 2 | 3; agent: (typeof leaderboard)[number] }[];
            return (
              <div className="relative w-full max-w-[700px] -mx-2 sm:mx-auto items-end mb-4 isolate">
              <div
                aria-hidden
                className="pointer-events-none absolute -inset-x-16 -inset-y-6 -z-10"
                style={{
                  background:
                    "radial-gradient(58% 58% at 50% 60%, rgba(255,205,110,0.20) 0%, rgba(255,205,110,0.07) 48%, transparent 72%)",
                }}
              />
              <div className="grid items-end gap-0 w-full" style={{ gridTemplateColumns: "0.81fr 1fr 0.81fr" }}>
                {spots.map(({ rank, agent }) => (
                  <div
                    key={agent.id}
                    className={rank === 1 ? "relative z-10 -ml-1 -mr-1 sm:-ml-2.5 sm:-mr-2.5" : "relative z-0"}
                    style={rank !== 1 ? { width: "108%", marginInline: "-4%" } : undefined}
                  >
                    <PodiumCard rank={rank} name={agent.fullName || agent.name} count={agent.totalCustomers} photo={(agent as { photoUrl?: string | null }).photoUrl} prize={(agent as { rankPrize?: string | null }).rankPrize} />
                  </div>
                ))}
              </div>
              </div>
            );
          })()}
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
                    className="group flex items-center gap-3.5 px-4 py-3 rounded-xl border border-[#EFF1F5] bg-white hover:border-[#E0D5FB] hover:shadow-[0_6px_20px_-8px_rgba(37,99,235,0.18)] transition-all"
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
                              : "linear-gradient(90deg, #9B7CF4, #2563EB)",
                          }}
                        />
                      </div>
                    </div>

                    {/* Count */}
                    <div className="text-right flex-shrink-0">
                      <span className="text-[19px] font-bold tabular-nums text-[#6535C8]">{agent.totalCustomers}</span>
                      <p className="text-[10.5px] text-[#8A8FA3] leading-tight">customers</p>
                      {(boardPeriod === "today" || boardPeriod === "yesterday") && (
                        <p className="text-[10px] text-[#8A8FA3] mt-0.5">
                          <span className="font-semibold text-[#6535C8] tabular-nums">
                            {safeData.agentAllTime[agent.id] ?? 0}
                          </span>{" "}
                          {totalLabel}
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <div className="w-14 h-14 rounded-2xl bg-[#EFF6FF] border border-[#DBEAFE] flex items-center justify-center mb-4">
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
