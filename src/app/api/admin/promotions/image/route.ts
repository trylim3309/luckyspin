import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

// Serves a promotion's image as a real image response with ETag revalidation,
// instead of embedding multi-MB base64 strings in the promotions list response.
function getAdminFromSession(req: NextRequest) {
  const adminSession = req.cookies.get("admin_session");
  if (!adminSession) return null;
  try {
    return JSON.parse(Buffer.from(adminSession.value, "base64").toString());
  } catch {
    return null;
  }
}

type PromoImageEntry = { ts: number; etag: string; mime: string | null; bytes: Uint8Array | null };
const globalForPromoImages = globalThis as unknown as {
  promoImageCache?: Map<string, PromoImageEntry>;
};
const TTL = 60000;

export async function GET(req: NextRequest) {
  try {
    if (!getAdminFromSession(req)) {
      return new NextResponse(null, { status: 401 });
    }
    const id = req.nextUrl.searchParams.get("id");
    if (!id) return new NextResponse(null, { status: 400 });

    const cache = (globalForPromoImages.promoImageCache ??= new Map());
    const now = Date.now();
    const cached = cache.get(id);
    if (cached && now - cached.ts < TTL) {
      if (req.headers.get("if-none-match")?.includes(cached.etag)) {
        return new NextResponse(null, { status: 304, headers: { etag: cached.etag, "Cache-Control": "no-cache" } });
      }
      if (cached.bytes && cached.mime) {
        return new NextResponse(cached.bytes as unknown as BodyInit, {
          headers: { "Content-Type": cached.mime, "Cache-Control": "no-cache", etag: cached.etag },
        });
      }
      return new NextResponse(null, { status: 404 });
    }

    const promo = await prisma.promotion.findUnique({
      where: { id },
      select: { imageUrl: true, updatedAt: true },
    });
    const etag = `W/"promo-${id}-${new Date(promo?.updatedAt ?? 0).getTime()}"`;

    const match = promo?.imageUrl ? /^data:([^;,]+)(;base64)?,([\s\S]*)$/.exec(promo.imageUrl) : null;
    if (match) {
      const bytes = match[2]
        ? new Uint8Array(Buffer.from(match[3], "base64"))
        : new Uint8Array(Buffer.from(decodeURIComponent(match[3])));
      if (cache.size > 6) cache.clear(); // bound the cache
      cache.set(id, { ts: Date.now(), etag, mime: match[1], bytes });
      return new NextResponse(bytes as unknown as BodyInit, {
        headers: { "Content-Type": match[1], "Cache-Control": "no-cache", etag },
      });
    }

    // No data-URL image; if it is an external URL, redirect to it.
    if (promo?.imageUrl && /^https?:\/\//.test(promo.imageUrl)) {
      cache.set(id, { ts: Date.now(), etag, mime: null, bytes: null });
      return NextResponse.redirect(promo.imageUrl);
    }

    cache.set(id, { ts: Date.now(), etag, mime: null, bytes: null });
    return new NextResponse(null, { status: 404, headers: { etag, "Cache-Control": "no-cache" } });
  } catch (error) {
    console.error("Promotion image error:", error);
    return new NextResponse(null, { status: 500 });
  }
}