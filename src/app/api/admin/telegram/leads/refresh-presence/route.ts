import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { Pool } from "pg";

// "Refresh presence": re-read live Telegram presence (online / recently /
// last week…) for the given leads. This needs Telegram (Telethon), which
// only the MDM backend can do — so this route proxies to MDM's
// POST /api/leads/refresh-presence (max 500/batch) and re-pulls the fresh
// last_active values into luckyspin.
//
// Requires on this host:
//   TELE_CRM_API_URL      (default http://localhost:8000)
//   TELE_CRM_ADMIN_USER   (MDM staff login)
//   TELE_CRM_ADMIN_PASSWORD

function getAdminSession(req: NextRequest) {
  const adminSession = req.cookies.get("admin_session");
  if (!adminSession) return null;
  try {
    return JSON.parse(Buffer.from(adminSession.value, "base64").toString());
  } catch {
    return null;
  }
}

async function mdmToken(apiUrl: string): Promise<string> {
  const user = process.env.TELE_CRM_ADMIN_USER;
  const pass = process.env.TELE_CRM_ADMIN_PASSWORD;
  if (!user || !pass) {
    throw new Error("MISSING_CREDENTIALS");
  }
  const res = await fetch(`${apiUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: user, password: pass }),
  });
  const data = await res.json().catch(() => ({}));
  // MDM shape: { user: {...}, token: { access_token, token_type, expires_in } }
  const token = data?.token?.access_token || data?.access_token || data?.token;
  if (!res.ok || !token) {
    throw new Error("MDM_LOGIN_FAILED");
  }
  return token as string;
}

export async function POST(req: NextRequest) {
  try {
    const session = getAdminSession(req);
    if (!session || session.type !== "admin") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const leadIds: string[] = Array.isArray(body.leadIds) ? body.leadIds.slice(0, 500) : [];
    if (leadIds.length === 0) {
      return NextResponse.json({ error: "leadIds required" }, { status: 400 });
    }

    // Map luckyspin ids -> MDM lead UUIDs
    const rows = await prisma.telegramLead.findMany({
      where: { id: { in: leadIds }, mdmId: { not: null } },
      select: { id: true, mdmId: true },
    });
    if (rows.length === 0) {
      return NextResponse.json({ error: "None of these leads have an MDM link (run Sync from MDM first)" }, { status: 400 });
    }
    const mdmIds = rows.map((r) => r.mdmId!);
    const luckyspinIdByMdm = new Map(rows.map((r) => [r.mdmId!, r.id]));

    const apiUrl = (process.env.TELE_CRM_API_URL || "http://localhost:8000").replace(/\/$/, "");
    const token = await mdmToken(apiUrl);

    // MDM caps each batch at 500
    let updated = 0;
    for (let i = 0; i < mdmIds.length; i += 500) {
      const batch = mdmIds.slice(i, i + 500);
      const res = await fetch(`${apiUrl}/api/leads/refresh-presence`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ lead_ids: batch }),
      });
      if (!res.ok) {
        const text = await res.text();
        throw new Error(`MDM refresh-presence failed (${res.status}): ${text.slice(0, 200)}`);
      }
      const data = await res.json().catch(() => ({}));
      updated += typeof data.updated === "number" ? data.updated : 0;
    }

    // Re-pull the refreshed rows from MDM into luckyspin
    const mdmUrl = process.env.TELE_CRM_DATABASE_URL;
    const luckyspinUrl = process.env.DATABASE_URL;
    if (mdmUrl && luckyspinUrl) {
      const mdm = new Pool({ connectionString: mdmUrl, connectionTimeoutMillis: 8000, max: 2 });
      const db = new Pool({ connectionString: luckyspinUrl, connectionTimeoutMillis: 8000, max: 2 });
      try {
        const { rows: fresh } = await mdm.query(
          `SELECT id AS mdm_id, telegram_user_id, last_active FROM leads WHERE id = ANY($1::uuid[])`,
          [mdmIds]
        );
        for (const f of fresh) {
          const luckyspinId = luckyspinIdByMdm.get(f.mdm_id);
          if (!luckyspinId) continue;
          await db.query(
            `UPDATE "TelegramLead" SET "lastActive" = $1, "syncedAt" = NOW(), "updatedAt" = NOW() WHERE "id" = $2`,
            [f.last_active || null, luckyspinId]
          );
        }
      } finally {
        await mdm.end();
        await db.end();
      }
    }

    return NextResponse.json({ success: true, refreshed: mdmIds.length, updated });
  } catch (error) {
    console.error("Presence refresh error:", error);
    const message = error instanceof Error ? error.message : "Unknown error";
    if (message === "MISSING_CREDENTIALS") {
      return NextResponse.json(
        { error: "Set TELE_CRM_ADMIN_USER and TELE_CRM_ADMIN_PASSWORD to refresh presence via the MDM system." },
        { status: 500 }
      );
    }
    if (message === "MDM_LOGIN_FAILED") {
      return NextResponse.json(
        { error: "Could not log in to the MDM system — check TELE_CRM_ADMIN_USER / TELE_CRM_ADMIN_PASSWORD or that the MDM backend is running." },
        { status: 502 }
      );
    }
    if (/fetch failed|ECONNREFUSED|ENOTFOUND|ETIMEDOUT/i.test(message)) {
      return NextResponse.json(
        { error: "MDM backend not reachable — start the MDM system locally, then try again." },
        { status: 502 }
      );
    }
    return NextResponse.json({ error: "Presence refresh failed: " + message }, { status: 500 });
  }
}
