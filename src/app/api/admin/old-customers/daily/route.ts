import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

// Daily results for Old Customers, read from the activity log (history is
// written on every save — the customer card itself holds only current state).

function getAdminSession(req: NextRequest) {
  const adminSession = req.cookies.get("admin_session");
  if (!adminSession) return null;
  try {
    return JSON.parse(Buffer.from(adminSession.value, "base64").toString());
  } catch {
    return null;
  }
}

export async function GET(req: NextRequest) {
  try {
    const session = getAdminSession(req);
    if (!session || session.type !== "admin") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = req.nextUrl;
    const team = searchParams.get("team") || "all";

    // Session can only see its teams unless the role allows all teams
    const canViewAllTeams = ["ADMIN", "SUPER_ADMIN", "MANAGER", "TEAM_LEADER"].includes(session.role);
    const requestedTeam = canViewAllTeams ? team : (session.teams || ["KING88"])[0];
    const scopeAll = canViewAllTeams && requestedTeam === "all";

    // Day window: a Cambodia (UTC+7) calendar day = 17:00 UTC of the previous
    // day through 16:59:59.999 UTC of the day itself.
    const dateParam = searchParams.get("date");
    const kstToday = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Phnom_Penh" });
    const dateStr = /^\d{4}-\d{2}-\d{2}$/.test(dateParam || "") ? dateParam! : kstToday;
    const dayStartUTC = new Date(dateStr + "T00:00:00.000Z").getTime() - 7 * 60 * 60 * 1000;
    const dayEndUTC = dayStartUTC + 24 * 60 * 60 * 1000 - 1;

    const where: Record<string, unknown> = {
      createdAt: { gte: new Date(dayStartUTC), lte: new Date(dayEndUTC) },
    };
    if (!scopeAll) {
      where.team = requestedTeam;
    }

    const activities = await prisma.oldCustomerActivity.findMany({
      where,
      select: { customerId: true, changed: true, result: true, action: true, actor: true },
    });

    // Summary by distinct customers (an agent may edit the same customer
    // several times a day — each customer counts once per metric)
    const contacted = new Set<string>();
    const returned = new Set<string>();
    const regular = new Set<string>();
    const blocked = new Set<string>();
    const spammed = new Set<string>();
    const byActor: Record<string, Set<string>> = {};

    for (const a of activities) {
      contacted.add(a.customerId);
      if (!byActor[a.actor]) byActor[a.actor] = new Set();
      byActor[a.actor].add(a.customerId);
      const changedSet = new Set(a.changed.split(","));
      if (changedSet.has("result") || changedSet.has("created")) {
        if (a.result === "RETURNED_PLAYER") returned.add(a.customerId);
        if (a.result === "REGULAR_PLAYER") regular.add(a.customerId);
      }
      if (changedSet.has("action")) {
        if (a.action === "BLOCKED") blocked.add(a.customerId);
        if (a.action === "SPAM") spammed.add(a.customerId);
      }
    }

    return NextResponse.json({
      date: dateStr,
      contacted: contacted.size,
      returned: returned.size,
      regular: regular.size,
      blocked: blocked.size,
      spammed: spammed.size,
      byActor: Object.fromEntries(Object.entries(byActor).map(([k, v]) => [k, v.size])),
    });
  } catch (error) {
    console.error("Old Customers Daily error:", error);
    return NextResponse.json({ error: "Failed to fetch daily summary" }, { status: 500 });
  }
}
