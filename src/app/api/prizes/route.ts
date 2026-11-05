import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

// Cache anchored on globalThis because Next dev (Turbopack) re-instantiates
// route modules per request, which silently disables a plain module-level cache.
const globalForPrizes = globalThis as unknown as {
  prizesCache: { data: any; timestamp: number; etag: string } | null | undefined;
};
const PRIZES_CACHE_TTL = 60000; // 1 minute cache

export async function GET(req: Request) {
  try {
    const now = Date.now();

    // Return cached data if fresh, or a 304 if the browser already has this version
    const cached = globalForPrizes.prizesCache;
    if (cached && now - cached.timestamp < PRIZES_CACHE_TTL) {
      const inm = req.headers.get("if-none-match");
      if (inm && inm.includes(cached.etag)) {
        return new NextResponse(null, { status: 304, headers: { etag: cached.etag, "Cache-Control": "no-cache" } });
      }
      return NextResponse.json(cached.data, { headers: { etag: cached.etag, "Cache-Control": "no-cache" } });
    }

    const prizes = await prisma.prize.findMany({
      where: { isActive: true },
      orderBy: { displayOrder: "asc" },
      select: {
        id: true,
        name: true,
        description: true,
        imageUrl: true,
        color: true,
        value: true,
        type: true,
        stock: true,
        probability: true,
        displayOrder: true,
      },
    });

    // ETag pinned to the row-update timestamp so prize edits bust the browser cache
    const maxMs = await prisma.prize.aggregate({ _max: { updatedAt: true } });
    const etag = `W/"pubprz-${prizes.length}-${new Date(maxMs._max.updatedAt ?? 0).getTime()}"`;

    globalForPrizes.prizesCache = { data: { prizes }, timestamp: Date.now(), etag };

    const inm = req.headers.get("if-none-match");
    if (inm && inm.includes(etag)) {
      return new NextResponse(null, { status: 304, headers: { etag, "Cache-Control": "no-cache" } });
    }
    return NextResponse.json({ prizes }, { headers: { etag, "Cache-Control": "no-cache" } });
  } catch (error) {
    console.error("Prizes fetch error:", error);
    return NextResponse.json({ error: "Failed to fetch prizes" }, { status: 500 });
  }
}