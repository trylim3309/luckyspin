import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET(req: NextRequest) {
  try {
    // Project only the needed fields: the row carries a multi-MB base64
    // adminLogoUrl which must not be transferred from the DB for a response
    // that discards it. updatedAt powers the ETag so repeat visitor loads hit
    // a tiny 304 instead of re-downloading the wheel logo.
    const settings = await prisma.campaignSetting.findFirst({
      where: { isActive: true },
      select: { wheelLogoUrl: true, updatedAt: true },
    });
    const etag = `W/"pubset-${new Date(settings?.updatedAt ?? 0).getTime()}"`;
    const inm = req.headers.get("if-none-match");
    if (inm && inm.includes(etag)) {
      return new NextResponse(null, { status: 304, headers: { etag, "Cache-Control": "no-cache" } });
    }
    return NextResponse.json({ wheelLogoUrl: settings?.wheelLogoUrl || null }, { headers: { etag, "Cache-Control": "no-cache" } });
  } catch (error) {
    return NextResponse.json({ wheelLogoUrl: null });
  }
}
