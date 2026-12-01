import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import { computePriority, resultForPlayDate } from "@/lib/priority";

// Helper: get admin session from cookie
function getAdminSession(req: NextRequest) {
  const adminSession = req.cookies.get("admin_session");
  if (!adminSession) return null;
  try {
    return JSON.parse(Buffer.from(adminSession.value, "base64").toString());
  } catch {
    return null;
  }
}

// Best-effort history logging: a save never fails because logging failed.
function logActivity(
  customer: {
    id: string; accountId: string; name: string; team: string;
    callStatus: string; action: string; result: string; priority: string; remarks: string | null;
    lastPlayDate?: Date | null;
  },
  changed: string[],
  actor: string
) {
  if (changed.length === 0) return;
  prisma.oldCustomerActivity
    .create({
      data: {
        customerId: customer.id,
        accountId: customer.accountId,
        customerName: customer.name,
        team: customer.team as never,
        actor,
        changed: changed.join(","),
        callStatus: customer.callStatus,
        action: customer.action,
        result: customer.result,
        priority: customer.priority,
        remarks: customer.remarks,
        // Day-by-day: the row carries the play date that produced this result
        ...(changed.includes("lastPlayDate") ? { lastPlayDate: customer.lastPlayDate } : {}),
      },
    })
    .catch((err: unknown) => console.error("Activity log failed:", err));
}

export async function GET(req: NextRequest) {
  try {
    const session = getAdminSession(req);
    if (!session || session.type !== "admin") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = req.nextUrl;
    const dateFilter = searchParams.get("dateFilter") || "all";
    const team = searchParams.get("team");
    const search = searchParams.get("search") || "";
    const page = parseInt(searchParams.get("page") || "1", 10);
    const limit = parseInt(searchParams.get("limit") || "100", 10);
    const offset = (page - 1) * limit;

    // Get user's team from session
    const userTeams = session.teams || ["KING88"];
    const userTeam = userTeams[0];
    // Users with admin/manager roles can see all teams, others see only their team's data
    const canViewAllTeams = ["ADMIN", "SUPER_ADMIN", "MANAGER", "TEAM_LEADER"].includes(session.role);

    // Build date filter - use Cambodia timezone (UTC+7)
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

    let dateFrom: Date | undefined;
    let dateTo: Date | undefined;

    if (dateFilter === "today") {
      // Today = show all customers (no date filter - for follow-up)
      // No date filter
    } else if (dateFilter === "thisWeek") {
      // This week in Cambodia = Monday 17:00 UTC to now
      const dayOfWeek = new Date(Date.UTC(cambodiaYear, cambodiaMonth - 1, cambodiaDay)).getDay();
      const daysToMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
      const monday17 = new Date(Date.UTC(cambodiaYear, cambodiaMonth - 1, cambodiaDay - daysToMonday, 17, 0, 0));
      dateFrom = monday17;
      dateTo = now;
    } else if (dateFilter === "thisMonth") {
      const monthStart17 = new Date(Date.UTC(cambodiaYear, cambodiaMonth - 1, 1, 17, 0, 0));
      dateFrom = monthStart17;
      dateTo = now;
    } else if (dateFilter === "lastMonth") {
      // Last month = 17:00 UTC on 1st of last month to 16:59:59 UTC on last day of last month
      let lmMonth = cambodiaMonth - 1;
      let lmYear = cambodiaYear;
      if (lmMonth < 1) {
        lmMonth = 12;
        lmYear--;
      }
      const lastMonthStart17 = new Date(Date.UTC(lmYear, lmMonth - 1, 1, 17, 0, 0));
      const lastDayOfLastMonth = new Date(Date.UTC(lmYear, lmMonth, 0)).getUTCDate();
      const lastMonthEnd17 = new Date(Date.UTC(lmYear, lmMonth - 1, lastDayOfLastMonth, 16, 59, 59, 999));
      dateFrom = lastMonthStart17;
      dateTo = lastMonthEnd17;
    } else if (dateFilter === "custom") {
      const dateFromParam = searchParams.get("dateFrom");
      const dateToParam = searchParams.get("dateTo");
      if (dateFromParam) dateFrom = new Date(dateFromParam);
      if (dateToParam) dateTo = new Date(dateToParam + "T23:59:59");
    }

    const where: Prisma.OldCustomerWhereInput = {};

    // Users with admin/manager roles can see all teams, others see only their team's data
    if (!canViewAllTeams) {
      where.team = userTeam as any;
    } else if (team && team !== "all") {
      where.team = team as any;
    }

    // Result Summary endpoint (user 2026-12-01): plays per period counted by
    // result, team-scoped only — independent of the sheet's filters. A play
    // is grouped under the period its lastPlayDate falls in (Cambodia time,
    // 17:00 UTC convention shared with the week/month ranges above).
    if (searchParams.get("summary") === "result") {
      const period = searchParams.get("summaryPeriod") || "today";
      const d1 = new Date(Date.UTC(cambodiaYear, cambodiaMonth - 1, cambodiaDay - 1, 17, 0, 0));
      const d1End = new Date(Date.UTC(cambodiaYear, cambodiaMonth - 1, cambodiaDay, 16, 59, 59, 999));
      const d2 = new Date(Date.UTC(cambodiaYear, cambodiaMonth - 1, cambodiaDay - 2, 17, 0, 0));
      const d2End = new Date(Date.UTC(cambodiaYear, cambodiaMonth - 1, cambodiaDay - 1, 16, 59, 59, 999));
      let window: { gte: Date; lte: Date };
      if (period === "yesterday") {
        window = { gte: d2, lte: d2End };
      } else if (period === "thisWeek") {
        const dayOfWeek = new Date(Date.UTC(cambodiaYear, cambodiaMonth - 1, cambodiaDay)).getDay();
        const daysToMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
        // Cambodia Monday-MIDNIGHT = (Monday date - 1) at 17:00 UTC. NB: the
        // sheet's createdAt week/month ranges use 17:00 UTC ON the start date
        // (= midnight of the NEXT Cambodia day) — a pre-existing quirk; play
        // windows must anchor to the Cambodia day a play actually happened on.
        window = {
          gte: new Date(Date.UTC(cambodiaYear, cambodiaMonth - 1, cambodiaDay - daysToMonday - 1, 17, 0, 0)),
          lte: d1End,
        };
      } else if (period === "thisMonth") {
        // Cambodia 1st-of-month midnight = the 1st minus one day at 17:00 UTC
        window = {
          gte: new Date(Date.UTC(cambodiaYear, cambodiaMonth - 1, 0, 17, 0, 0)),
          lte: d1End,
        };
      } else {
        // today
        window = { gte: d1, lte: d1End };
      }
      const rows = await prisma.oldCustomer.groupBy({
        by: ["result"],
        where: { ...where, lastPlayDate: window },
        _count: true,
      });
      const summary: Record<string, number> = {};
      let totalPlayed = 0;
      for (const r of rows) {
        summary[String(r.result)] = r._count;
        totalPlayed += r._count;
      }
      return NextResponse.json({ summary, totalPlayed });
    }

    // Today filter: no date filter, show all (client transforms action/result for display)
    if (dateFilter !== "today" && dateFrom && dateTo) {
      where.createdAt = { gte: dateFrom, lte: dateTo };
    }
    if (searchParams.get("telegramId") && searchParams.get("telegramId") !== "all") {
      const telegramParam = searchParams.get("telegramId");
      if (telegramParam === "__blank__") {
        where.telegramId = null;
      } else {
        where.telegramId = telegramParam;
      }
    }
    // where.AND accepts a single clause or an array (union type) — always
    // append as an array so multiple AND-filter blocks co-exist.
    const pushAnd = (clause: Prisma.OldCustomerWhereInput) => {
      where.AND = where.AND
        ? Array.isArray(where.AND) ? [...where.AND, clause] : [where.AND, clause]
        : [clause];
    };

    if (search) {
      pushAnd({
        OR: [
          { name: { contains: search, mode: "insensitive" } },
          { phone: { contains: search, mode: "insensitive" } },
          { accountId: { contains: search, mode: "insensitive" } },
        ],
      });
    }
    if (searchParams.get("callStatus") && searchParams.get("callStatus") !== "all") {
      where.callStatus = searchParams.get("callStatus") as any;
    }

    // Apply action filter for all date modes (including "today")
    const actionParam = searchParams.get("action");
    const followUpNotToday = searchParams.get("followUpNotToday") === "true";
    if (followUpNotToday && dateFilter === "today") {
      // For "__none__" filter on today tab, return customers where followUpDate != today
      // This includes: null, past dates, and future dates (matching client transformation)
      const today = new Date().toISOString().split("T")[0];
      const todayStart = new Date(today + "T00:00:00.000Z");
      const todayEnd = new Date(today + "T23:59:59.999Z");
      // Return customers where followUpDate is NOT today (including null).
      // NOTE: Prisma's `not: { gte, lte }` does NOT mean "outside the window"
      // (it ANDs the negations and matches nothing extra), so spell the two
      // out-of-window branches out explicitly. Wrapped in AND so it co-exists
      // with the result filter above.
      pushAnd({
        OR: [
          { followUpDate: null },
          { followUpDate: { lt: todayStart } },
          { followUpDate: { gt: todayEnd } },
        ],
      });
    } else if (actionParam && actionParam !== "all" && actionParam !== "") {
      where.action = actionParam as any;
    } else if (actionParam === "" && !followUpNotToday) {
      // Filter for empty action (cast to any to bypass type check since DB may have empty strings)
      // Only apply when NOT using followUpNotToday (which already handles "__none__" on today)
      (where as any).action = "";
    }

    // Apply result filter for all date modes. On "today" the filter matches
    // the DISPLAY value (see todayDisplayResult in OldCustomersPage):
    //   អត់ទាន់លេង (NOT_PLAYED_YET) -> no play recorded today
    //   លេងធម្មតា / លេងវិញ          -> stored value AND a play recorded today
    // On every other date mode the filter matches the stored value as before.
    // Uses where.AND + { OR } so it can never clobber the search/follow-up
    // OR blocks below (plain where.OR assignments silently overwrite each
    // other — that was a latent search+filter bug).
    const resultParam = searchParams.get("result");
    if (resultParam && resultParam !== "all" && dateFilter === "today") {
      const khMidnightF = new Date(Date.UTC(cambodiaYear, cambodiaMonth - 1, cambodiaDay - 1, 17, 0, 0));
      const khMidnightEndF = new Date(Date.UTC(cambodiaYear, cambodiaMonth - 1, cambodiaDay, 16, 59, 59, 999));
      if (resultParam === "NOT_PLAYED_YET") {
        // Not played today: lastPlayDate outside today's window (null included)
        pushAnd({
          OR: [
            { lastPlayDate: null },
            { lastPlayDate: { lt: khMidnightF } },
            { lastPlayDate: { gt: khMidnightEndF } },
          ],
        });
      } else {
        where.result = resultParam as any;
        pushAnd({ lastPlayDate: { gte: khMidnightF, lte: khMidnightEndF } });
      }
    } else if (resultParam && resultParam !== "all") {
      where.result = resultParam as any;
    }
    if (searchParams.get("type") && searchParams.get("type") !== "all") {
      where.type = searchParams.get("type") as any;
    }
    if (searchParams.get("priority") && searchParams.get("priority") !== "all") {
      where.priority = searchParams.get("priority") as any;
    }
    const remarksParam = searchParams.get("remarks");
    if (remarksParam && remarksParam !== "all") {
      if (remarksParam === "__blank__" || remarksParam === "no_remarks") {
        where.remarks = null;
      } else {
        where.remarks = remarksParam;
      }
    }

    // Client-side account-ID filter moved server-side (was filtering the full
    // 10k-row response in the browser). Case-insensitive to match the old
    // `.toUpperCase()` comparison.
    const accountIdsParam = searchParams.get("accountIds");
    if (accountIdsParam) {
      try {
        const ids: string[] = JSON.parse(accountIdsParam);
        if (Array.isArray(ids) && ids.length > 0) {
          where.accountId = { in: ids, mode: "insensitive" } as never;
        }
      } catch {
        // ignore malformed filter
      }
    }

    const [total, telegramContacts] = await Promise.all([
      prisma.oldCustomer.count({ where }),
      // Fetch telegram contacts to resolve telegram names
      prisma.telegramContact.findMany({
        select: { id: true, name: true, username: true, phone: true },
      }),
    ]);

    // Aggregate stats server-side (counts of the filtered set) so the client
    // no longer needs to download every row just to compute tallies. Mirrors
    // the client's "today-tab" display transformation: rows whose followUpDate
    // is today keep their action; every row whose play is NOT recorded today
    // (lastPlayDate) displays as result=NOT_PLAYED_YET — see todayDisplayResult
    // in OldCustomersPage. Rows followed up today keep their stored action.
    // With a specific result filter the transformed row set is already
    // display-consistent (the filter above matches today semantics), so the
    // transform still applies and the tally counts what the sheet shows.
    const actionParamRaw = actionParam && actionParam !== "all" ? actionParam : undefined;
    const isSpecificActionFilter = !!actionParamRaw;
    const applyTodayTransform = dateFilter === "today" && !isSpecificActionFilter;

    const mapEmptyAction = (rows: { action: string | null; _count: number }[]) =>
      rows.reduce<Record<string, number>>((acc, r) => {
        const key = r.action === "" || r.action === null ? "__none__" : String(r.action);
        acc[key] = (acc[key] || 0) + r._count;
        return acc;
      }, {});

    const groupCounts = <T extends { type: string | null; _count: number } | { result: string | null; _count: number }>(rows: T[], key: "type" | "result") =>
      rows.reduce<Record<string, number>>((acc, r) => {
        const k = String((r as { type?: string | null; result?: string | null })[key]);
        acc[k] = (acc[k] || 0) + r._count;
        return acc;
      }, {});

    let stats: { action: Record<string, number>; result: Record<string, number>; type: Record<string, number> };
    if (applyTodayTransform) {
      const todayIso = new Date().toISOString().split("T")[0];
      const todayStart = new Date(todayIso + "T00:00:00.000Z");
      const todayEnd = new Date(todayIso + "T23:59:59.999Z");
      const todayWhere: Prisma.OldCustomerWhereInput = { ...where, followUpDate: { gte: todayStart, lte: todayEnd } };
      // Cambodia "played today" window: midnight in UTC+7 = 17:00 UTC the
      // previous day (same convention as the week/month ranges above). A row
      // outside it displays អត់ទាន់លេង, so its stored result must not count.
      const khMidnight = new Date(Date.UTC(cambodiaYear, cambodiaMonth - 1, cambodiaDay - 1, 17, 0, 0));
      const khMidnightEnd = new Date(Date.UTC(cambodiaYear, cambodiaMonth - 1, cambodiaDay, 16, 59, 59, 999));
      const playedTodayWhere: Prisma.OldCustomerWhereInput = {
        ...where,
        lastPlayDate: { gte: khMidnight, lte: khMidnightEnd },
      };
      const [aRows, playedRows, tRowsAll, countToday] = await Promise.all([
        // action: rows followed up today keep their action; all other rows
        // display an empty action column (counted as "__none__")
        prisma.oldCustomer.groupBy({ by: ["action"], where: todayWhere, _count: true }),
        // result: rows played today count with their stored (transformed)
        // result; all other rows fold into NOT_PLAYED_YET below
        prisma.oldCustomer.groupBy({ by: ["result"], where: playedTodayWhere, _count: true }),
        prisma.oldCustomer.groupBy({ by: ["type"], where, _count: true }),
        prisma.oldCustomer.count({ where: todayWhere }),
      ]);
      const countRest = Math.max(total - countToday, 0);
      const playedCount = playedRows.reduce((sum, r) => sum + r._count, 0);
      const notPlayedTodayCount = Math.max(total - playedCount, 0);
      const actionStats = mapEmptyAction(aRows);
      if (countRest > 0 || countToday === 0) {
        actionStats.__none__ = (actionStats.__none__ || 0) + countRest;
      }
      const resultStats = groupCounts(playedRows, "result");
      if (notPlayedTodayCount > 0) {
        resultStats.NOT_PLAYED_YET = (resultStats.NOT_PLAYED_YET || 0) + notPlayedTodayCount;
      }
      const typeStats = groupCounts(tRowsAll, "type");
      stats = { action: actionStats, result: resultStats, type: typeStats };
    } else {
      const [aRows, rRows, tRows] = await Promise.all([
        prisma.oldCustomer.groupBy({ by: ["action"], where, _count: true }),
        prisma.oldCustomer.groupBy({ by: ["result"], where, _count: true }),
        prisma.oldCustomer.groupBy({ by: ["type"], where, _count: true }),
      ]);
      stats = { action: mapEmptyAction(aRows), result: groupCounts(rRows, "result"), type: groupCounts(tRows, "type") };
    }

    // statsOnly: the client refreshes the tallies after an inline edit without
    // re-fetching rows — edited rows are pinned in place and filters must not
    // eject them from view.
    if (searchParams.get("statsOnly") === "1") {
      return NextResponse.json({
        customers: [],
        total,
        page,
        limit,
        loadedAt: new Date().toISOString(),
        stats,
      });
    }

    const customers = await prisma.oldCustomer.findMany({
      where,
      orderBy: { accountId: "desc" },
      take: limit,
      skip: offset,
    });

    // Build a map for fast telegram lookup
    const telegramMap = new Map(telegramContacts.map((c) => [c.id, c]));

    // Attach telegramContact to each customer
    const customersWithTelegram = customers.map((c) => ({
      ...c,
      telegramContact: c.telegramId ? (telegramMap.get(c.telegramId) ?? null) : null,
    }));

    // Capture time RIGHT after database query for accurate follow-up load time
    const loadedAt = new Date();

    return NextResponse.json({
      customers: customersWithTelegram,
      total,
      page,
      limit,
      loadedAt: loadedAt.toISOString(),
      stats,
    });
  } catch (error) {
    console.error("Old Customers GET error:", error);
    return NextResponse.json({ error: "Failed to fetch customers" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = getAdminSession(req);
    if (!session || session.type !== "admin") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();

    // Auto Add: copy from New Customers where accountId IS NOT NULL AND result = DEPOSIT
    if (body.action === "autoAdd") {
      // Get all existing accountIds in Old Customers
      const existingOldCustomers = await prisma.oldCustomer.findMany({
        select: { accountId: true },
      });
      const existingAccountIds = new Set(existingOldCustomers.map(c => c.accountId?.toUpperCase()).filter(Boolean));

      // Find New Customers with accountId (no result filter)
      const newCustomers = await prisma.customer.findMany({
        where: {
          accountId: { not: null },
        },
        select: {
          accountId: true,
          name: true,
          phone: true,
          telegramId: true,
          team: true,
          createdAt: true,
        },
      });

      // Filter to only those not in Old Customers
      const toAdd = newCustomers.filter(c => c.accountId && !existingAccountIds.has(c.accountId.toUpperCase()));

      const addedCustomers: any[] = [];
      for (const c of toAdd) {
        const customer = await prisma.oldCustomer.create({
          data: {
            accountId: c.accountId!,
            name: c.name || "",
            phone: c.phone,
            callStatus: "CHATTED",
            action: "CHATTED_SUCCESS",
            telegramId: c.telegramId,
            result: "NOT_PLAYED_YET",
            type: "SMALL",
            priority: "LAPSED", // no play date known for auto-added rows
            team: c.team,
            createdAt: c.createdAt,
          },
        });
        addedCustomers.push(customer);
      }

      return NextResponse.json({ added: addedCustomers.length, total: toAdd.length, customers: addedCustomers });
    }

    // Auto-generate accountId if not provided (for quick-add temp rows)
    const accountId = body.accountId || `TEMP-${Date.now()}-${Math.random().toString(36).substr(2, 6).toUpperCase()}`;

    const customer = await prisma.oldCustomer.create({
      data: {
        accountId,
        name: body.name || "",
        phone: body.phone || null,
        callStatus: body.callStatus || "NOT_CONTACTED",
        telegramId: body.telegramId || null,
        lastPlayDate: body.lastPlayDate ? new Date(body.lastPlayDate) : null,
        result: body.result || "NOT_PLAYED_YET",
        followUpDate: body.followUpDate ? new Date(body.followUpDate) : null,
        type: body.type || "SMALL",
        priority: body.priority || "LAPSED",
        remarks: body.remarks || null,
        team: body.team || "KING88",
        // action is omitted so DB default is used
      },
    });

    // History: log the creation itself so the daily view includes it
    logActivity(
      customer as never,
      ["created"],
      session.fullName || session.name || "admin"
    );

    // Manually resolve telegramContact (no relation defined in schema)
    const telegramContact = customer.telegramId
      ? await prisma.telegramContact.findUnique({ where: { id: customer.telegramId } })
      : null;

    return NextResponse.json({ customer: { ...customer, telegramContact } }, { status: 201 });
  } catch (error) {
    console.error("Old Customers POST error:", error);
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json({ error: "Failed to create customer", details: message }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const session = getAdminSession(req);
    if (!session || session.type !== "admin") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    if (!body.id) {
      return NextResponse.json({ error: "Customer ID required" }, { status: 400 });
    }

    // Needed for the stop-gap result rule (previous last play date)
    const existing = await prisma.oldCustomer.findUnique({
      where: { id: body.id },
      select: { id: true, lastPlayDate: true },
    });
    if (!existing) {
      return NextResponse.json({ error: "Customer not found" }, { status: 404 });
    }

    const updateData: Record<string, unknown> = {};
    const allowed = ["accountId", "name", "phone", "callStatus", "telegramId", "action", "lastPlayDate", "result", "followUpDate", "type", "priority", "remarks", "team"];
    for (const field of allowed) {
      if (body[field] !== undefined) {
        if (field === "lastPlayDate" || field === "followUpDate") {
          updateData[field] = body[field] ? new Date(body[field]) : null;
        } else {
          updateData[field] = body[field];
        }
      }
    }

    if (body.telegramId === null) {
      updateData.telegramId = null;
    }

    // Auto-rules — one server-side source (src/lib/priority.ts). Triggered
    // only by these edits; direct priority/result edits stay manual.
    if ("lastPlayDate" in updateData) {
      updateData.priority = computePriority(updateData.lastPlayDate);
      // Keep the gap chain: the previous play date is the lastPlayDate this
      // change replaced (src/lib/priority.ts resultForPlayDate). Clearing a
      // date leaves the chain (and the result) untouched. Explicit agent
      // result picks in the same save still win.
      const oldDate = existing.lastPlayDate ? new Date(existing.lastPlayDate) : null;
      const newDate = updateData.lastPlayDate ? new Date(updateData.lastPlayDate as string | Date) : null;
      if (newDate && oldDate && oldDate.getTime() !== newDate.getTime()) {
        updateData.previousPlayDate = oldDate;
      }
      const explicitResult = body.result === "REGULAR_PLAYER" || body.result === "RETURNED_PLAYER";
      // Stop-gap rule: a NEW play date implies a result. Gap = previous play
      // -> this play; no previous on record -> old customer coming back ->
      // លេងវិញ. Re-saving the same date is not a new play, so nothing is
      // derived and the stored result can never snap back — that was the bug
      // that got today-tab forcing removed. An explicit agent pick in the
      // same save always wins, and clearing a date never touches the result.
      if (!explicitResult && newDate) {
        if (!oldDate) {
          updateData.result = "RETURNED_PLAYER";
        } else if (newDate.getTime() !== oldDate.getTime()) {
          updateData.result = resultForPlayDate(newDate, oldDate);
        }
      }
    } else if (updateData.result === "REGULAR_PLAYER" || updateData.result === "RETURNED_PLAYER") {
      // Marking someone as playing without a date implies a play today
      if (existing.lastPlayDate) updateData.previousPlayDate = new Date(existing.lastPlayDate);
      updateData.lastPlayDate = new Date();
      updateData.priority = computePriority(updateData.lastPlayDate);
    }

    const updatedCustomer = await prisma.oldCustomer.update({
      where: { id: body.id },
      data: updateData,
    });

    // History: log what changed (values as they now stand) — never blocks the save
    const changed = Object.keys(updateData);
    logActivity(
      updatedCustomer as never,
      changed,
      session.fullName || session.name || "admin"
    );

    // Manually resolve telegramContact (no relation defined in schema)
    const telegramContact = updatedCustomer.telegramId
      ? await prisma.telegramContact.findUnique({ where: { id: updatedCustomer.telegramId } })
      : null;

    return NextResponse.json({ customer: { ...updatedCustomer, telegramContact } });
  } catch (error) {
    console.error("Old Customers PUT error:", error);
    // Handle unique constraint violation on accountId
    if (error instanceof Error && error.message.includes("Unique constraint")) {
      return NextResponse.json({ error: "Account ID already exists. Please use a different ID." }, { status: 400 });
    }
    return NextResponse.json({ error: "Failed to update customer" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const session = getAdminSession(req);
    if (!session || session.type !== "admin") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");
    const deleteAll = searchParams.get("deleteAll") === "true";

    if (deleteAll) {
      // Delete all old customers
      const result = await prisma.oldCustomer.deleteMany({});
      await prisma.oldCustomerActivity.deleteMany({});
      return NextResponse.json({ success: true, deleted: result.count });
    }

    if (!id) {
      return NextResponse.json({ error: "Customer ID required" }, { status: 400 });
    }

    await prisma.oldCustomer.delete({ where: { id } });
    await prisma.oldCustomerActivity.deleteMany({ where: { customerId: id } });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Old Customers DELETE error:", error);
    return NextResponse.json({ error: "Failed to delete customer" }, { status: 500 });
  }
}
