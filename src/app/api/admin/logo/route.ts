import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

// Serves the admin logo as a real image response instead of shipping the whole
// multi-MB settings JSON to the browser on every admin session load. The
// browser revalidates with the ETag (tiny 304) and any logo/settings edit
// changes updatedAt and busts caches automatically.
// globalThis-anchored cache because Next dev re-instantiates route modules per
// request; without it, even 304 revalidations would re-read the 2.3 MB TOAST row.
type LogoEntry = {
  ts: number;
  etag: string;
  mime: string | null;
  bytes: Uint8Array | null;
};
const globalForLogo = globalThis as unknown as { logoCache?: LogoEntry };
const LOGO_CACHE_TTL = 60000;

export async function GET(req: NextRequest) {
  try {
    const now = Date.now();
    const cached = globalForLogo.logoCache;
    if (cached) {
      if (req.headers.get("if-none-match")?.includes(cached.etag)) {
        return new NextResponse(null, { status: 304, headers: { etag: cached.etag, "Cache-Control": "no-cache" } });
      }
      if (now - cached.ts < LOGO_CACHE_TTL && cached.bytes && cached.mime) {
        return new NextResponse(cached.bytes as unknown as BodyInit, {
          headers: { "Content-Type": cached.mime, "Cache-Control": "no-cache", etag: cached.etag },
        });
      }
      if (now - cached.ts < LOGO_CACHE_TTL) {
        return new NextResponse(null, { status: 404 });
      }
    }

    const settings = await prisma.campaignSetting.findFirst({
      where: { isActive: true },
      select: { adminLogoUrl: true, updatedAt: true },
    });

    const etag = `W/"logo-${new Date(settings?.updatedAt ?? 0).getTime()}"`;

    // Data URL -> raw image bytes. Plain http(s) URLs redirect through.
    const logo = settings?.adminLogoUrl;
    const match = logo ? /^data:([^;,]+)(;base64)?,([\s\S]*)$/.exec(logo) : null;
    if (match) {
      const bytes = match[2]
        ? new Uint8Array(Buffer.from(match[3], "base64"))
        : new Uint8Array(Buffer.from(decodeURIComponent(match[3])));
      globalForLogo.logoCache = { ts: Date.now(), etag, mime: match[1], bytes };
      return new NextResponse(bytes as unknown as BodyInit, {
        headers: { "Content-Type": match[1], "Cache-Control": "no-cache", etag },
      });
    }

    globalForLogo.logoCache = { ts: Date.now(), etag, mime: null, bytes: null };
    if (logo && /^https?:\/\//.test(logo)) {
      return NextResponse.redirect(logo);
    }
    return new NextResponse(null, { status: 404 });
  } catch (error) {
    console.error("Admin logo error:", error);
    return new NextResponse(null, { status: 500 });
  }
}