import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";

export async function GET(req: NextRequest) {
  try {
    const adminSession = req.cookies.get("admin_session");
    if (!adminSession) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    let session;
    try {
      session = JSON.parse(Buffer.from(adminSession.value, "base64").toString());
    } catch {
      return NextResponse.json({ error: "Invalid session" }, { status: 401 });
    }

    if (!session || !session.id || !session.type) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    // Build date filters using Cambodia timezone (UTC+7)
    const now = new Date();
    const utcDateStr = now.toISOString().slice(0, 10);
    const [utcYear, utcMonth, utcDay] = utcDateStr.split("-").map(Number);

    let cambodiaYear = utcYear;
    let cambodiaMonth = utcMonth;
    let cambodiaDay = utcDay;
    const utcHour = parseInt(now.toISOString().slice(11, 13), 10);
    if (utcHour + 7 >= 24) {
      cambodiaDay++;
      const daysInMonth = new Date(Date.UTC(cambodiaYear, cambodiaMonth, 0)).getDate();
      if (cambodiaDay > daysInMonth) {
        cambodiaDay = 1;
        cambodiaMonth++;
        if (cambodiaMonth > 12) {
          cambodiaMonth = 1;
          cambodiaYear++;
        }
      }
    }

    const today = new Date(Date.UTC(cambodiaYear, cambodiaMonth - 1, cambodiaDay, 0, 0, 0));
    const todayEnd = new Date(Date.UTC(cambodiaYear, cambodiaMonth - 1, cambodiaDay, 23, 59, 59, 999));

    // Yesterday window (same convention as `today`; Date.UTC rolls day 0 back to previous month)
    const yesterday = new Date(Date.UTC(cambodiaYear, cambodiaMonth - 1, cambodiaDay - 1, 0, 0, 0));
    const yesterdayEnd = new Date(Date.UTC(cambodiaYear, cambodiaMonth - 1, cambodiaDay - 1, 23, 59, 59, 999));

    // This week = start of current week in Cambodia timezone (Monday 00:00 ICT = Sunday 17:00 UTC)
    let cambodiaDateWeek = new Date(now.getTime() + 7 * 60 * 60 * 1000);
    const cmYearWeek = cambodiaDateWeek.getUTCFullYear();
    const cmMonthWeek = cambodiaDateWeek.getUTCMonth();
    const cmDayWeek = cambodiaDateWeek.getUTCDate();
    const cmDayOfWeek = cambodiaDateWeek.getUTCDay(); // 0 = Sunday
    // Go back to Monday (if Sunday, go back 6 days; otherwise go back cmDayOfWeek days to get to previous Sunday 17:00 UTC)
    const daysToMonday = cmDayOfWeek === 0 ? 6 : cmDayOfWeek;
    const weekStart = new Date(Date.UTC(cmYearWeek, cmMonthWeek, cmDayWeek - daysToMonday, 17, 0, 0, 0));

    // This month = 1st of month 17:00 UTC (same calculation as customers API)
    let cambodiaDateMonth = new Date(now.getTime() + 7 * 60 * 60 * 1000);
    const cmYear = cambodiaDateMonth.getUTCFullYear();
    const cmMonth = cambodiaDateMonth.getUTCMonth();
    const monthStart = new Date(Date.UTC(cmYear, cmMonth, 1, 17, 0, 0, 0) - 24 * 60 * 60 * 1000);

    // Last month = 1st of last month 17:00 UTC to last day of last month 16:59:59 UTC
    let lmMonth = cmMonth;
    let lmYear = cmYear;
    if (lmMonth < 1) {
      lmMonth = 12;
      lmYear--;
    }
    const lastMonthStart = new Date(Date.UTC(lmYear, lmMonth - 1, 1, 17, 0, 0));
    const lastDayOfLastMonth = new Date(Date.UTC(lmYear, lmMonth, 0)).getUTCDate();
    const lastMonthEnd = new Date(Date.UTC(lmYear, lmMonth - 1, lastDayOfLastMonth, 16, 59, 59, 999));

    const { searchParams } = req.nextUrl;
    const team = searchParams.get("team");
    const isRestricted = session.role === "AGENT" || session.role === "TEAM_LEADER";
    const canViewAllTeams = ["ADMIN", "SUPER_ADMIN", "MANAGER"].includes(session.role);
    const userTeams = session.teams || ["KING88"];

    // Deposit condition: accountId exists AND result = DEPOSIT (matching New Customers stats)
    const depositCondition = { accountId: { not: null }, result: "DEPOSIT" as const };

    // Filter by team if specified
    const teamFilter = team && team !== "all" ? [team as string] : null;

    // All agents are visible to everyone (per product decision: normal users
    // see agents from other teams too). The team filter is purely a view filter.
    let teamAgentsWhere: any = {};
    if (teamFilter) {
      teamAgentsWhere = { teams: { hasSome: teamFilter } };
    }
    // Old Customers playing counts scope to the same selected team
    const oldPlayingWhere: Prisma.OldCustomerWhereInput = {
      result: { in: ["REGULAR_PLAYER", "RETURNED_PLAYER"] },
      ...(teamFilter ? { team: teamFilter[0] as Prisma.EnumTeamFilter } : {}),
    };
    const teamAgents = await prisma.adminUser.findMany({
      where: teamAgentsWhere,
      select: { id: true, name: true, fullName: true, role: true, teams: true, photoUrl: true, isActive: true },
    });

    const teamAgentIds = teamAgents.map(a => a.id);
    const agentMap = new Map(teamAgents.map(a => [a.id, a]));

    // Active commission plans (latest first): each plan defines rank prizes
    // for agents inside its teams, so the leaderboard can show what each
    // podium position wins.
    const activePlans = await prisma.saleCommissionPlan.findMany({
      where: { isActive: true },
      orderBy: { createdAt: "desc" },
    });
    // Among active plans covering the agent's team, pick the newest one this
    // position can earn from: a per-unit commission plan (rate x achievement)
    // or a plan that defines a prize for the given podium rank.
    const planForAgentRank = (agentTeams: string[], rankIdx: number) => {
      const key = `rank${rankIdx + 1}Prize` as const;
      return activePlans.find((p) => {
        const pt = (p as any).teams || [];
        const covers = pt.length === 0 || (agentTeams || []).some((t: string) => pt.includes(t));
        const earns =
          ((p as any).prizeMode === "perNumber" && (p as any).prizeValue > 0) ||
          ((p as any)[key] || 0) > 0;
        return covers && earns ? p : null;
      }) as any;
    };

    // Base condition: filter by team agents and deposit (same as New Customers)
    const baseCondition = { agentId: { in: teamAgentIds }, ...depositCondition, createdAt: { gte: monthStart } };

    // All downstream aggregates depend only on teamAgentIds — run them in
    // parallel so total latency is 2 DB round-trips instead of 6 sequential
    // ones (each round-trip costs the full network latency to the DB host).
    const [customerStats, teamTotals, teamTotalsLastMonth, monthCustomers, todayCustomers, weekCustomers, lastMonthCustomers, lastMonthAgentStats, todayAgentStats, lifetimeAgentStats, yesterdayAgentStats, oldTodayCount, oldWeekCount, oldMonthCount, oldLastMonthCount] = await Promise.all([
      prisma.customer.groupBy({
        by: ["agentId"],
        where: baseCondition,
        _count: true,
      }),
      prisma.customer.groupBy({
        by: ["team"],
        where: baseCondition,
        _count: true,
      }),
      // Last-month per-team totals for the By Team tabs
      prisma.customer.groupBy({
        by: ["team"],
        where: { agentId: { in: teamAgentIds }, ...depositCondition, createdAt: { gte: lastMonthStart, lte: lastMonthEnd } },
        _count: true,
      }),
      prisma.customer.count({ where: baseCondition }),
      prisma.customer.count({
        where: { agentId: { in: teamAgentIds }, ...depositCondition, createdAt: { gte: today } },
      }),
      prisma.customer.count({
        where: { agentId: { in: teamAgentIds }, ...depositCondition, createdAt: { gte: weekStart } },
      }),
      prisma.customer.count({
        where: { agentId: { in: teamAgentIds }, ...depositCondition, createdAt: { gte: lastMonthStart, lte: lastMonthEnd } },
      }),
      prisma.customer.groupBy({
        by: ["agentId"],
        where: { agentId: { in: teamAgentIds }, ...depositCondition, createdAt: { gte: lastMonthStart, lte: lastMonthEnd } },
        _count: true,
      }),
      prisma.customer.groupBy({
        by: ["agentId"],
        where: { agentId: { in: teamAgentIds }, ...depositCondition, createdAt: { gte: today } },
        _count: true,
      }),
      // all-time totals per agent (Today tab shows each agent's running total)
      prisma.customer.groupBy({
        by: ["agentId"],
        where: { agentId: { in: teamAgentIds }, ...depositCondition },
        _count: true,
      }),
      prisma.customer.groupBy({
        by: ["agentId"],
        where: { agentId: { in: teamAgentIds }, ...depositCondition, createdAt: { gte: yesterday, lte: yesterdayEnd } },
        _count: true,
      }),
      // Old Customers panel: playing old customers (result = លេងធម្មតា or
      // លេងវិញ, user request 2026-11-30) counted per last-play window
      prisma.oldCustomer.count({
        where: { ...oldPlayingWhere, lastPlayDate: { gte: today, lte: todayEnd } },
      }),
      prisma.oldCustomer.count({
        where: { ...oldPlayingWhere, lastPlayDate: { gte: weekStart } },
      }),
      prisma.oldCustomer.count({
        where: { ...oldPlayingWhere, lastPlayDate: { gte: monthStart } },
      }),
      prisma.oldCustomer.count({
        where: { ...oldPlayingWhere, lastPlayDate: { gte: lastMonthStart, lte: lastMonthEnd } },
      }),
    ]);

    // Build agent customer list with counts (shared shape across all three periods)
    const rankedAgents = (
      stats: { agentId: string | null; _count: number }[]
    ) =>
      stats
        .filter(
          (s): s is { agentId: string; _count: number } =>
            !!s.agentId && agentMap.has(s.agentId)
        )
        .map(stat => {
          const agent = agentMap.get(stat.agentId)!;
          return {
            id: stat.agentId,
            name: agent.fullName || agent.name || "Unknown",
            role: agent.role,
            teams: agent.teams,
            photoUrl: agent.photoUrl || null,
            totalCustomers: stat._count,
            rankPrize: "" as string,
          };
        })
        .sort((a, b) => b.totalCustomers - a.totalCustomers);

    // Attach the commission prize for the podium ranks (1st, 2nd, 3rd) from
    // the newest active plan covering the agent's team.
    const attachRankPrizes = (list: any[]) => {
      list.slice(0, 3).forEach((agent, i) => {
        const plan = planForAgentRank(agent.teams, i);
        if (!plan) return;
        // Below the plan's target value, the podium card shows no amount at all
        const target = Number((plan as any).targetValue) || 0;
        if (target > 0 && (agent.totalCustomers || 0) < target) return;
        const label = PRIZE_TYPE_LABEL[plan.prizeType] || plan.prizeType;
        if ((plan as any).prizeMode === "perNumber" && (plan as any).prizeValue > 0) {
          // Commission accrues automatically from the agent's real numbers
          const rate = (plan as any).prizeValue;
          const amount = Math.round(rate * (agent.totalCustomers || 0) * 100) / 100;
          agent.rankPrize = `${amount} ${label}`;
          agent.rankTitle = `${plan.title} · ${rate} per ${agent.totalCustomers || 0} customers`;
          return;
        }
        const key = `rank${i + 1}Prize` as const;
        const prize = (plan as any)[key] || 0;
        if (prize > 0) {
          agent.rankPrize = `${prize} ${label}`;
          agent.rankTitle = plan.title;
        }
      });
      return list;
    };
    const PRIZE_TYPE_LABEL: Record<string, string> = { money: "USD", gift: "Gift", bonus: "Bonus" };

    const agentCustomerStats = attachRankPrizes(rankedAgents(customerStats));

    const lastMonthAgentCustomerStats = attachRankPrizes(rankedAgents(lastMonthAgentStats));

    // Today and Yesterday tabs list EVERY ACTIVE SALES agent of the viewer's
    // scope — agents without results that day appear with 0 (user request
    // 2026-11-28; active-only added the same day). Inactive accounts are
    // excluded, and ADMIN/SUPER_ADMIN accounts never appear on a sales agent
    // leaderboard. Other tabs keep showing only agents with results.
    const zeroFilledAgents = (stats: { agentId: string | null; _count: number }[]) =>
      teamAgents
        .filter(a => a.isActive !== false && !["ADMIN", "SUPER_ADMIN"].includes(a.role || ""))
        .map(a => {
          const stat = stats.find(s => s.agentId === a.id);
          return {
            id: a.id,
            name: a.fullName || a.name || "Unknown",
            role: a.role,
            teams: a.teams,
            photoUrl: a.photoUrl || null,
            totalCustomers: stat?._count || 0,
            rankPrize: "" as string,
          };
        })
        .sort((a, b) => b.totalCustomers - a.totalCustomers);

    const todayAgentCustomerStats = attachRankPrizes(zeroFilledAgents(todayAgentStats));

    const yesterdayAgentCustomerStats = attachRankPrizes(zeroFilledAgents(yesterdayAgentStats));

    // All-time totals as a lookup for the Today tab (agentId → lifetime count)
    const agentAllTime: Record<string, number> = {};
    for (const s of lifetimeAgentStats) {
      if (s.agentId) agentAllTime[s.agentId] = s._count;
    }

    const teamStatsMap: Record<string, number> = { KING88: 0, SKY24: 0, B88: 0 };
    for (const t of teamTotals) {
      teamStatsMap[t.team] = t._count;
    }

    const teamStatsLastMonthMap: Record<string, number> = { KING88: 0, SKY24: 0, B88: 0 };
    for (const t of teamTotalsLastMonth) {
      teamStatsLastMonthMap[t.team] = t._count;
    }

    const totalCustomersAllTime = Object.values(agentAllTime).reduce((s, v) => s + v, 0);

    return NextResponse.json({
      todayCustomers,
      weekCustomers,
      monthCustomers,
      lastMonthCustomers,
      totalCustomersAllTime,
      teamStats: teamStatsMap,
      teamStatsLastMonth: teamStatsLastMonthMap,
      agentStats: agentCustomerStats,
      lastMonthAgentStats: lastMonthAgentCustomerStats,
      todayAgentStats: todayAgentCustomerStats,
      yesterdayAgentStats: yesterdayAgentCustomerStats,
      agentAllTime,
      // Old Customers panel: playing counts (result លេងធម្មតា / លេងវិញ) by
      // last-play window
      oldCustomerStats: {
        today: oldTodayCount,
        thisWeek: oldWeekCount,
        thisMonth: oldMonthCount,
        lastMonth: oldLastMonthCount,
      },
      userTeams: userTeams,
      isRestricted: isRestricted,
      canViewAllTeams: canViewAllTeams,
    });
  } catch (error) {
    console.error("Dashboard error:", error);
    return NextResponse.json({ error: "Failed to fetch dashboard" }, { status: 500 });
  }
}
