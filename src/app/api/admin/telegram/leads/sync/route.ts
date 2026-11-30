import { NextRequest, NextResponse } from "next/server";
import { Pool } from "pg";

// Pulls leads from the MDM (tele_crm) PostgreSQL and upserts them into
// luckyspin's TelegramLead table. Read-only on the MDM side. Batched
// ON CONFLICT upserts (~30k leads), so one sync takes seconds. Run from the
// dev machine (or wherever TELE_CRM_DATABASE_URL points) — the button just
// reports "MDM not reachable" when this host can't connect.

function getAdminSession(req: NextRequest) {
  const adminSession = req.cookies.get("admin_session");
  if (!adminSession) return null;
  try {
    return JSON.parse(Buffer.from(adminSession.value, "base64").toString());
  } catch {
    return null;
  }
}

const SYNC_SQL = `
  SELECT
    l.id AS mdm_id,
    l.telegram_user_id, l.access_hash,
    l.first_name, l.last_name, l.username, l.phone, l.has_phone,
    l.status, l.lead_score, l.last_active,
    l.telegram_contact_status, l.company_group_status, l.created_at,
    (SELECT string_agg(t.name, ', ' ORDER BY t.name)
       FROM lead_tags lt JOIN tags t ON t.id = lt.tag_id
      WHERE lt.lead_id = l.id) AS tags,
    (SELECT string_agg(DISTINCT g.name, ', ')
       FROM group_members gm JOIN telegram_groups g ON g.id = gm.group_id
      WHERE gm.lead_id = l.id) AS source_groups
  FROM leads l
`;

const COLS = [
  "id", "mdmId", "telegramUserId", "firstName", "lastName", "username", "phone", "status",
  "accessHash", "hasPhone", "leadScore", "lastActive",
  "telegramContactStatus", "companyGroupStatus", "tags", "sourceGroups", "syncedAt",
];

export async function POST(req: NextRequest) {
  try {
    const session = getAdminSession(req);
    if (!session || session.type !== "admin") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const mdmUrl = process.env.TELE_CRM_DATABASE_URL;
    if (!mdmUrl) {
      return NextResponse.json({ error: "TELE_CRM_DATABASE_URL is not configured" }, { status: 500 });
    }
    const luckyspinUrl = process.env.DATABASE_URL;
    if (!luckyspinUrl) {
      return NextResponse.json({ error: "DATABASE_URL is not configured" }, { status: 500 });
    }

    const mdm = new Pool({ connectionString: mdmUrl, connectionTimeoutMillis: 8000, max: 2 });
    const db = new Pool({ connectionString: luckyspinUrl, connectionTimeoutMillis: 8000, max: 2 });
    try {
      const { rows } = await mdm.query(SYNC_SQL);
      if (rows.length === 0) {
        return NextResponse.json({ synced: 0, created: 0, updated: 0, syncedAt: new Date().toISOString() });
      }

      // Deletion pass: MDM cleans its own lead table (restricted / deleted /
      // invalid accounts disappear) — drop luckyspin's orphans so the team
      // never contacts dead accounts. Legacy rows (no mdmId) are untouched.
      const mdmLive = new Set(
        (await mdm.query(`SELECT id::text AS id FROM leads`)).rows.map((r: any) => r.id)
      );
      let removed = 0;
      const doomed = (
        await db.query(
          `SELECT id FROM "TelegramLead" WHERE "mdmId" IS NOT NULL AND NOT ("mdmId" = ANY($1::text[]))`,
          [Array.from(mdmLive)]
        )
      ).rows.map((r: any) => r.id);
      for (let i = 0; i < doomed.length; i += 500) {
        const chunk = doomed.slice(i, i + 500);
        const res = await db.query(`DELETE FROM "TelegramLead" WHERE id = ANY($1::text[])`, [chunk]);
        removed += res.rowCount ?? 0;
      }

      // Batched upserts: INSERT ... ON CONFLICT DO UPDATE (500 rows/chunk)
      const now = Date.now();
      const chunkSize = 500;
      let created = 0;
      let updated = 0;
      for (let start = 0; start < rows.length; start += chunkSize) {
        const chunk = rows.slice(start, start + chunkSize);
        const params: unknown[] = [];
        const tuples = chunk.map((r: any) => {
          // cuid() default is a Prisma-side function — supply ids for raw SQL
          const vals = [
            "c" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
            r.mdm_id || null,
            String(r.telegram_user_id),
            r.first_name || null,
            r.last_name || null,
            r.username || null,
            r.phone || null,
            r.status || "new",
            r.access_hash || null,
            !!r.has_phone,
            r.lead_score ?? 0,
            r.last_active || null,
            r.telegram_contact_status || null,
            r.company_group_status || null,
            r.tags || null,
            r.source_groups || null,
            new Date(),
          ];
          const base = params.length;
          vals.forEach(v => params.push(v));
          return "(" + vals.map((_, j) => `$${base + j + 1}`).join(",") + ")";
        });
        const updates = COLS.filter((col) => col !== "telegramUserId" && col !== "id")
          .map(col => `"${col}" = EXCLUDED."${col}"`)
          .join(", ");
        // xmax = 0 marks freshly inserted rows (updated rows carry a real xmax)
        const res = await db.query(
          `INSERT INTO "TelegramLead" (${COLS.map(c => `"${c}"`).join(",")})
           VALUES ${tuples.join(",")}
           ON CONFLICT ("telegramUserId") DO UPDATE SET ${updates}, "updatedAt" = NOW()
           RETURNING (xmax = 0) AS inserted`,
          params
        );
        for (const r of res.rows as { inserted: boolean }[]) {
          if (r.inserted) created++;
          else updated++;
        }
      }

      return NextResponse.json({
        synced: rows.length,
        created,
        updated,
        removed,
        syncedAt: new Date().toISOString(),
        seconds: Math.round((Date.now() - now) / 1000),
      });
    } finally {
      await mdm.end();
      await db.end();
    }
  } catch (error) {
    console.error("Leads sync error:", error);
    const message = error instanceof Error ? error.message : "Unknown error";
    const messageText = /connect|ECONNREFUSED|timeout|ENOTFOUND|ETIMEDOUT/i.test(message)
      ? "MDM (tele_crm) not reachable — start the MDM backend locally, then try again."
      : "Sync failed: " + message;
    return NextResponse.json({ error: messageText }, { status: 500 });
  }
}
