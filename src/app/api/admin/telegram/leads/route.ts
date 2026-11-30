import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

function getAdminSession(req: NextRequest) {
  const adminSession = req.cookies.get("admin_session");
  if (!adminSession) return null;
  try {
    return JSON.parse(Buffer.from(adminSession.value, "base64").toString());
  } catch {
    return null;
  }
}

// Leads list with server-side filters (30k+ rows — never filter in browser).
// Mirrors the MDM leads page: search, status, has-username, has-phone,
// telegram-contact, last-active, source-group text match, score sort.
export async function GET(req: NextRequest) {
  try {
    const session = getAdminSession(req);
    if (!session || session.type !== "admin") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = req.nextUrl;
    const search = (searchParams.get("search") || "").trim();
    const status = searchParams.get("status") || "all";
    const hasUsername = searchParams.get("hasUsername") || "all";
    const hasPhone = searchParams.get("hasPhone") || "all";
    const lastActive = searchParams.get("lastActive") || "all";
    const contactStatus = searchParams.get("contactStatus") || "all";
    const sourceGroup = (searchParams.get("sourceGroup") || "").trim();
    const sort = searchParams.get("sort") || "newest"; // newest | score
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
    const limit = Math.min(200, Math.max(10, parseInt(searchParams.get("limit") || "50", 10)));

    const where: Record<string, unknown> = {};
    if (search) {
      const q = search.replace(/^@/, "");
      where.OR = [
        { firstName: { contains: search, mode: "insensitive" } },
        { lastName: { contains: search, mode: "insensitive" } },
        { username: { contains: q, mode: "insensitive" } },
        { phone: { contains: search } },
        { telegramUserId: { contains: search } },
      ];
    }
    if (status !== "all") where.status = status;
    if (hasUsername === "yes") where.username = { not: null };
    if (hasUsername === "no") where.username = null;
    if (hasPhone === "yes") where.phone = { not: null };
    if (hasPhone === "no") where.phone = null;
    if (lastActive !== "all") where.lastActive = lastActive;
    if (contactStatus !== "all") where.telegramContactStatus = contactStatus;
    if (sourceGroup && sourceGroup.toLowerCase() !== "all") where.sourceGroups = { contains: sourceGroup, mode: "insensitive" };

    const [total, statuses, leads, groupRows] = await Promise.all([
      prisma.telegramLead.count({ where }),
      prisma.telegramLead.groupBy({ by: ["status"], _count: true }),
      prisma.telegramLead.findMany({
        where,
        orderBy: sort === "score" ? [{ leadScore: "desc" }, { createdAt: "desc" }] : [{ createdAt: "desc" }],
        take: limit,
        skip: (page - 1) * limit,
      }),
      // Distinct source-group names for the Group filter dropdown
      prisma.$queryRaw<{ name: string }[]>`
        SELECT DISTINCT trim(unnest(string_to_array("sourceGroups", ', '))) AS name
        FROM "TelegramLead"
        WHERE "sourceGroups" IS NOT NULL AND "sourceGroups" <> ''
        ORDER BY 1`,
    ]);

    const groups = groupRows.map((g) => String(g.name).trim()).filter((n) => n && n.toLowerCase() !== "admin");

    const counts: Record<string, number> = {};
    for (const s of statuses) counts[String(s.status)] = s._count;

    const lastSync = leads
      .map((l) => (l as { syncedAt?: Date | null }).syncedAt ?? null)
      .filter((t): t is Date => !!t)
      .reduce<Date | null>((mx, t) => (!mx || t > mx ? t : mx), null);

    return NextResponse.json({
      leads,
      total,
      page,
      limit,
      pages: Math.max(1, Math.ceil(total / limit)),
      counts,
      groups,
      lastSyncedAt: lastSync ? new Date(lastSync).toISOString() : null,
    });
  } catch (error) {
    console.error("Telegram leads GET error:", error);
    return NextResponse.json({ error: "Failed to fetch leads" }, { status: 500 });
  }
}
