import { NextRequest, NextResponse } from "next/server";

// Proxies lead photos from the MDM system's public files endpoint
// (/api/files/leads/u_<telegram_user_id>.jpg). Same-origin for the browser:
// avatars work wherever the Sync from MDM button works — no client-side MDM
// URL, no baking. Falls back to 404 (UI shows initials) when MDM is
// unreachable or the lead has no cached photo.
import { Readable } from "stream";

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

    const uid = String(req.nextUrl.searchParams.get("telegramUserId") || "").replace(/[^0-9]/g, "");
    if (!uid) {
      return NextResponse.json({ error: "telegramUserId required" }, { status: 400 });
    }

    const apiUrl = (process.env.TELE_CRM_API_URL || "").replace(/\/$/, "");
    if (!apiUrl) {
      return NextResponse.json({ error: "MDM not configured" }, { status: 404 });
    }

    const url = `${apiUrl}/api/files/leads/u_${uid}.jpg`;
    const upstream = await fetch(url, { signal: AbortSignal.timeout(15000) });
    if (!upstream.ok || !(upstream.headers.get("content-type") || "").startsWith("image/")) {
      return NextResponse.json({ error: "Photo not available" }, { status: 404 });
    }

    // Stream the bytes through with long browser caching (photos rarely change)
    return new NextResponse(upstream.body as ReadableStream<Uint8Array>, {
      status: 200,
      headers: {
        "Content-Type": upstream.headers.get("content-type") || "image/jpeg",
        "Content-Length": upstream.headers.get("content-length") || "",
        "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
      },
    });
  } catch (error) {
    console.error("Lead photo proxy error:", error);
    return NextResponse.json({ error: "Photo fetch failed" }, { status: 404 });
  }
}
