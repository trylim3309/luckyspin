import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { broadcast, REALTIME_EVENTS } from "@/lib/realtime";

function getAdminSession(req: NextRequest) {
  const adminSession = req.cookies.get("admin_session");
  if (!adminSession) return null;
  try {
    return JSON.parse(Buffer.from(adminSession.value, "base64").toString());
  } catch {
    return null;
  }
}

// Auth is required on all handlers (this route historically had none).
// GET returns 401 without a session; writers additionally require
// SUPER_ADMIN/ADMIN/MANAGER roles.
const WRITE_ROLES = ["SUPER_ADMIN", "ADMIN", "MANAGER"];

export async function GET(req: NextRequest) {
  const session = getAdminSession(req);
  if (!session || session.type !== "admin") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const conditions = await prisma.spinCondition.findMany({
      orderBy: { createdAt: "desc" },
      include: { owner: { select: { id: true, title: true, team: true, gameType: true } } },
    });

    return NextResponse.json({ conditions });
  } catch (error) {
    console.error("Conditions GET error:", error);
    return NextResponse.json({ error: "Failed to fetch conditions" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const session = getAdminSession(req);
  if (!session || session.type !== "admin") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!WRITE_ROLES.includes(session.role)) {
    return NextResponse.json({ error: "Only admins can manage spin conditions" }, { status: 403 });
  }
  try {
    const body = await req.json();

    const condition = await prisma.spinCondition.create({
      data: {
        name: body.name,
        spinType: body.spinType || "FIXED",
        maxSpins: body.maxSpins ?? 0,
        maxSpinsPerDay: body.maxSpinsPerDay ?? 10,
        minBalanceRequired: body.minBalanceRequired ?? 0,
        zeroBalanceCanSpin: body.zeroBalanceCanSpin ?? false,
        freeSpinEnabled: body.freeSpinEnabled ?? true,
        ipLimitEnabled: body.ipLimitEnabled ?? false,
        deviceLimitEnabled: body.deviceLimitEnabled ?? false,
        winCooldownMinutes: body.winCooldownMinutes ?? 0,
        startDate: body.startDate ? new Date(body.startDate) : null,
        endDate: body.endDate ? new Date(body.endDate) : null,
        isActive: body.isActive ?? true,
        // Dedicated rules for a game: also point the game at this row
        promotionId: body.promotionId || null,
      },
    });

    if (body.promotionId) {
      await prisma.promotion.update({
        where: { id: body.promotionId },
        data: { spinConditionId: condition.id },
      }).catch(() => {});
    }

    broadcast(REALTIME_EVENTS.CONDITION_UPDATED, condition);

    return NextResponse.json({ condition });
  } catch (error) {
    console.error("Conditions POST error:", error);
    return NextResponse.json({ error: "Failed to create condition" }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  const session = getAdminSession(req);
  if (!session || session.type !== "admin") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!WRITE_ROLES.includes(session.role)) {
    return NextResponse.json({ error: "Only admins can manage spin conditions" }, { status: 403 });
  }
  try {
    const body = await req.json();

    if (!body.id) {
      return NextResponse.json({ error: "Condition ID required" }, { status: 400 });
    }

    const condition = await prisma.spinCondition.update({
      where: { id: body.id },
      data: {
        name: body.name,
        spinType: body.spinType || "FIXED",
        maxSpins: body.maxSpins ?? 0,
        maxSpinsPerDay: body.maxSpinsPerDay ?? 10,
        minBalanceRequired: body.minBalanceRequired,
        zeroBalanceCanSpin: body.zeroBalanceCanSpin,
        freeSpinEnabled: body.freeSpinEnabled,
        ipLimitEnabled: body.ipLimitEnabled,
        deviceLimitEnabled: body.deviceLimitEnabled,
        winCooldownMinutes: body.winCooldownMinutes,
        startDate: body.startDate ? new Date(body.startDate) : null,
        endDate: body.endDate ? new Date(body.endDate) : null,
        isActive: body.isActive,
      },
    });

    broadcast(REALTIME_EVENTS.CONDITION_UPDATED, condition);

    return NextResponse.json({ condition });
  } catch (error) {
    console.error("Conditions PUT error:", error);
    return NextResponse.json({ error: "Failed to update condition" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const session = getAdminSession(req);
  if (!session || session.type !== "admin") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!WRITE_ROLES.includes(session.role)) {
    return NextResponse.json({ error: "Only admins can manage spin conditions" }, { status: 403 });
  }
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json({ error: "Condition ID required" }, { status: 400 });
    }

    await prisma.spinCondition.delete({
      where: { id },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Conditions DELETE error:", error);
    return NextResponse.json({ error: "Failed to delete condition" }, { status: 500 });
  }
}