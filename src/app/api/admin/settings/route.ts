import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { broadcast, REALTIME_EVENTS } from "@/lib/realtime";

function getAdminFromSession(req: NextRequest) {
  const adminSession = req.cookies.get("admin_session");
  if (!adminSession) return null;

  try {
    return JSON.parse(Buffer.from(adminSession.value, "base64").toString());
  } catch {
    return null;
  }
}

// GET cache: the settings row includes multi-MB base64 logos, making this the
// heaviest response in the app. Cache anchored on globalThis because Next dev
// (Turbopack) re-instantiates route modules per request, which would silently
// disable a plain module-level cache. Invalidated on every write below.
const globalForSettings = globalThis as unknown as {
  settingsCache: { data: any; timestamp: number } | null | undefined;
};
const SETTINGS_CACHE_TTL = 60000;
function invalidateSettingsCache() {
  globalForSettings.settingsCache = null;
}

export async function GET(req: NextRequest) {
  try {
    const now = Date.now();
    if (globalForSettings.settingsCache && now - globalForSettings.settingsCache.timestamp < SETTINGS_CACHE_TTL) {
      return etagHit(req, globalForSettings.settingsCache.data, settingsEtag(globalForSettings.settingsCache.data.settings));
    }

    let settings = await prisma.campaignSetting.findFirst({ where: { isActive: true } });

    // Auto-create settings if none exist
    if (!settings) {
      settings = await prisma.campaignSetting.create({
        data: { name: "default", isActive: true },
      });
    }

    const data = { settings };
    globalForSettings.settingsCache = { data, timestamp: Date.now() };
    return etagHit(req, data, settingsEtag(settings));
  } catch (error) {
    console.error("Failed to fetch settings:", error);
    return NextResponse.json({ error: "Failed to fetch settings" }, { status: 500 });
  }
}

// The settings row carries multi-MB base64 logos, so repeat fetches would keep
// re-downloading it. ETag from updatedAt lets the browser revalidate with a
// tiny 304; any settings write changes updatedAt and busts the cache.
function settingsEtag(settings: { id: string; updatedAt: Date | string }) {
  const t = new Date(settings.updatedAt).getTime();
  return `W/"set-${settings.id}-${t}"`;
}

function etagHit(req: NextRequest, data: unknown, etag: string) {
  const inm = req.headers.get(ifNoneMatch);
  if (inm && inm.includes(etag)) {
    return new NextResponse(null, { status: 304, headers: { [etagHeader]: etag, "Cache-Control": "no-cache" } });
  }
  return NextResponse.json(data, { headers: { [etagHeader]: etag, "Cache-Control": "no-cache" } });
}

const ifNoneMatch = "if-none-match";
const etagHeader = "etag";

export async function PUT(req: NextRequest) {
  try {
    const session = getAdminFromSession(req);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const { id, wheelLogoUrl, adminLogoUrl, ...rest } = body;

    if (id) {
      const updated = await prisma.campaignSetting.update({
        where: { id },
        data: { wheelLogoUrl, adminLogoUrl, ...rest },
      });
      invalidateSettingsCache();
      broadcast(REALTIME_EVENTS.SETTINGS_UPDATED, updated);
      return NextResponse.json({ settings: updated });
    }

    // Create new if no id — try to find existing inactive one first
    const existing = await prisma.campaignSetting.findFirst();
    if (existing) {
      const updated = await prisma.campaignSetting.update({
        where: { id: existing.id },
        data: { wheelLogoUrl, adminLogoUrl, isActive: true, ...rest },
      });
      invalidateSettingsCache();
      broadcast(REALTIME_EVENTS.SETTINGS_UPDATED, updated);
      return NextResponse.json({ settings: updated });
    }

    const created = await prisma.campaignSetting.create({
      data: { name: "default", isActive: true, wheelLogoUrl, adminLogoUrl, ...rest },
    });
    invalidateSettingsCache();
    broadcast(REALTIME_EVENTS.SETTINGS_UPDATED, created);
    return NextResponse.json({ settings: created });
  } catch (error) {
    console.error("Failed to update settings:", error);
    return NextResponse.json({ error: "Failed to update settings" }, { status: 500 });
  }
}
