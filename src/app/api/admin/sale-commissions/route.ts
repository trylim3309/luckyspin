import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

// Access mirrors the sidebar: SUPER_ADMIN / unrestricted, or holders of the
// "promotions" permission (Marketing Management section owns this feature).
function canManage(session: { role?: string; permissions?: string[] }): boolean {
  if (session.role === "SUPER_ADMIN" || !session.permissions || session.permissions.length === 0) {
    return true;
  }
  return session.permissions.includes("sale_commission");
}

async function readSession(req: NextRequest): Promise<{ ok: boolean; status?: number; error?: string; data?: any }> {
  const v = req.cookies.get("admin_session");
  if (!v) return { ok: false, status: 401, error: "Unauthorized" };
  try {
    const cookie = JSON.parse(Buffer.from(v.value, "base64").toString());
    if (cookie.type !== "admin") return { ok: false, status: 403, error: "Forbidden" };
    // Permissions/role/teams from the DB row live (cookie is login-time frozen).
    const dbUser = await prisma.adminUser.findUnique({
      where: { id: cookie.id },
      select: { id: true, name: true, role: true, permissions: true, teams: true, isActive: true },
    });
    if (!dbUser) return { ok: false, status: 403, error: "Account not found" };
    if (dbUser.isActive === false) return { ok: false, status: 403, error: "Account is inactive" };
    return {
      ok: true,
      data: {
        id: dbUser.id,
        name: cookie.name || dbUser.name,
        role: dbUser.role,
        permissions: dbUser.permissions || [],
        teams: dbUser.teams || ["KING88"],
      },
    };
  } catch {
    return { ok: false, status: 401, error: "Invalid session" };
  }
}

export async function GET(req: NextRequest) {
  try {
    const session = await readSession(req);
    if (!session.ok) return NextResponse.json({ error: session.error }, { status: session.status });
    if (!canManage(session.data)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const plans = await prisma.saleCommissionPlan.findMany({
      orderBy: { createdAt: "desc" },
    });
    return NextResponse.json({
      plans: plans.map((p) => ({ ...p, isActive: p.isActive ?? true })),
      total: plans.length,
    });
  } catch (error) {
    console.error("Sale commission GET error:", error);
    return NextResponse.json({ error: "Failed to fetch plans" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await readSession(req);
    if (!session.ok) return NextResponse.json({ error: session.error }, { status: session.status });
    if (!canManage(session.data)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const body = await req.json();
    if (!body.title) {
      return NextResponse.json({ error: "Title is required" }, { status: 400 });
    }
    const plan = await prisma.saleCommissionPlan.create({
      data: {
        title: String(body.title),
        teams: Array.isArray(body.teams) ? body.teams : [],
        agentId: body.agentId || null,
        targetType: body.targetType || "balance",
        targetValue: Number(body.targetValue) || 0,
        periodStart: body.periodStart ? new Date(body.periodStart) : null,
        periodEnd: body.periodEnd ? new Date(body.periodEnd) : null,
        prizeType: body.prizeType || "money",
        prizeMode: body.prizeMode || "fixed",
        rank1Prize: (body.prizeMode || "fixed") === "fixed" ? Number(body.rank1Prize) || 0 : 0,
        rank2Prize: (body.prizeMode || "fixed") === "fixed" ? Number(body.rank2Prize) || 0 : 0,
        rank3Prize: (body.prizeMode || "fixed") === "fixed" ? Number(body.rank3Prize) || 0 : 0,
        prizeValue: Number(body.prizeValue) || 0,
        prizeNote: body.prizeNote || null,
        isActive: body.isActive !== undefined ? !!body.isActive : true,
      },
    });
    return NextResponse.json({ plan });
  } catch (error) {
    console.error("Sale commission POST error:", error);
    return NextResponse.json({ error: "Failed to create plan" }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const session = await readSession(req);
    if (!session.ok) return NextResponse.json({ error: session.error }, { status: session.status });
    if (!canManage(session.data)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const body = await req.json();
    if (!body.id) {
      return NextResponse.json({ error: "Plan ID required" }, { status: 400 });
    }
    const updateData: Record<string, unknown> = {};
    if (body.title !== undefined) updateData.title = String(body.title);
    if (Array.isArray(body.teams)) updateData.teams = body.teams;
    if (body.agentId !== undefined) updateData.agentId = body.agentId || null;
    if (body.targetType !== undefined) updateData.targetType = body.targetType;
    if (body.targetValue !== undefined) updateData.targetValue = Number(body.targetValue) || 0;
    if (body.periodStart !== undefined) updateData.periodStart = body.periodStart ? new Date(body.periodStart) : null;
    if (body.periodEnd !== undefined) updateData.periodEnd = body.periodEnd ? new Date(body.periodEnd) : null;
    if (body.prizeType !== undefined) updateData.prizeType = body.prizeType;
    if (body.prizeMode !== undefined) updateData.prizeMode = body.prizeMode;
    const rankMode = body.prizeMode !== undefined ? body.prizeMode : undefined;
    if (body.rank1Prize !== undefined || rankMode) {
      const useRanks = rankMode === undefined ? true : rankMode === "fixed";
      updateData.rank1Prize = useRanks ? Number(body.rank1Prize) || 0 : 0;
      updateData.rank2Prize = useRanks ? Number(body.rank2Prize) || 0 : 0;
      updateData.rank3Prize = useRanks ? Number(body.rank3Prize) || 0 : 0;
    }
    if (body.prizeValue !== undefined) updateData.prizeValue = Number(body.prizeValue) || 0;
    if (body.prizeNote !== undefined) updateData.prizeNote = body.prizeNote || null;
    if (body.isActive !== undefined) updateData.isActive = !!body.isActive;

    const plan = await prisma.saleCommissionPlan.update({ where: { id: body.id }, data: updateData });
    return NextResponse.json({ plan });
  } catch (error) {
    console.error("Sale commission PUT error:", error);
    return NextResponse.json({ error: "Failed to update plan" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const session = await readSession(req);
    if (!session.ok) return NextResponse.json({ error: session.error }, { status: session.status });
    if (!canManage(session.data)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const id = new URL(req.url).searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "Plan ID required" }, { status: 400 });
    }
    await prisma.saleCommissionPlan.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Sale commission DELETE error:", error);
    return NextResponse.json({ error: "Failed to delete plan" }, { status: 500 });
  }
}
