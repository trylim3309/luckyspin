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

// Stats for the classic (global) wheel — it is not a Promotion row, but it is
// a game: shown as a special card on the admin Games page.
export async function GET(req: NextRequest) {
  try {
    const session = getAdminSession(req);
    if (!session || session.type !== "admin") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const [prizes, spins, players] = await Promise.all([
      prisma.prize.count({ where: { promotionId: null, isActive: true } }),
      prisma.spinResult.count({ where: { promotionId: null } }),
      prisma.user.count(),
    ]);

    return NextResponse.json({
      classicWheel: { prizes, spins, players },
    });
  } catch (error) {
    console.error("Classic wheel stats error:", error);
    return NextResponse.json({ error: "Failed to fetch stats" }, { status: 500 });
  }
}
