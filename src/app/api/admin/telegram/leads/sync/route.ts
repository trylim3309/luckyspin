import { NextRequest, NextResponse } from "next/server";
import { Pool } from "pg";

// "Sync from MDM": pulls all leads from the MDM (tele_crm) system into
// luckyspin's TelegramLead table.
//  - DB mode   (TELE_CRM_DATABASE_URL set): direct Postgres reads (fastest,
//    used from the Mac / when MDM's DB is reachable).
//  - API mode  (TELE_CRM_API_URL set): reaches MDM through its HTTP API over
//    a tunnel (login -> /api/leads pagination). Used on production, where
//    only the HTTP side of MDM is reachable. access_hash is not exposed by
//    the API, so API mode preserves the stored hashes (presence keeps
//    working for existing rows; brand-new rows get hashes on the next
//    full sync from the Mac).

function getAdminSession(req: NextRequest) {
  const adminSession = req.cookies.get("admin_session");
  if (!adminSession) return null;
  try {
    return JSON.parse(Buffer.from(adminSession.value, "base64").toString());
  } catch {
    return null;
  }
}

const COLS = [
  "id", "mdmId", "telegramUserId", "firstName", "lastName", "username", "phone", "status",
  "accessHash", "hasPhone", "leadScore", "lastActive",
  "telegramContactStatus", "companyGroupStatus", "tags", "sourceGroups", "syncedAt",
];

interface LeadRow {
  mdm_id: string | null;
  telegram_user_id: string;
  access_hash: string | null;
  first_name: string | null;
  last_name: string | null;
  username: string | null;
  phone: string | null;
  has_phone: boolean;
  status: string;
  lead_score: number;
  last_active: string | null;
  telegram_contact_status: string | null;
  company_group_status: string | null;
  tags: string | null;
  source_groups: string | null;
}

const cuid = () =>
  "c" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

async function upsertIntoLuckyspin(db: Pool, rows: LeadRow[], opts: { preserveAccessHash: boolean }) {
  let created = 0;
  let updated = 0;
  const chunkSize = 500;
  for (let start = 0; start < rows.length; start += chunkSize) {
    const chunk = rows.slice(start, start + chunkSize);
    const params: unknown[] = [];
    const tuples = chunk.map((r) => {
      const vals = [
        cuid(), r.mdm_id || null, r.telegram_user_id,
        r.first_name || null, r.last_name || null, r.username || null, r.phone || null,
        r.status || "new", r.access_hash || null, !!r.has_phone, r.lead_score ?? 0,
        r.last_active || null, r.telegram_contact_status || null, r.company_group_status || null,
        r.tags || null, r.source_groups || null, new Date(),
      ];
      const base = params.length;
      vals.forEach((v) => params.push(v));
      return "(" + vals.map((_, j) => `$${base + j + 1}`).join(",") + ")";
    });
    const updates = COLS.filter((c) => c !== "telegramUserId" && c !== "id")
      .filter((c) => opts.preserveAccessHash ? c !== "accessHash" : true)
      .map((c) => `"${c}" = EXCLUDED."${c}"`)
      .join(", ");
    const res = await db.query(
      `INSERT INTO "TelegramLead" (${COLS.map((c) => `"${c}"`).join(",")})
       VALUES ${tuples.join(",")}
       ON CONFLICT ("telegramUserId") DO UPDATE SET ${updates}, "updatedAt" = NOW()
       RETURNING (xmax = 0) AS inserted`,
      params
    );
    for (const r of res.rows as unknown as { inserted: boolean }[]) {
      if (r.inserted) created++; else updated++;
    }
  }
  return { created, updated };
}

async function removeOrphans(db: Pool, mdmLive: Set<string>) {
  const res = await db.query<{ id: string }>(
    `SELECT id FROM "TelegramLead" WHERE "mdmId" IS NOT NULL AND NOT ("mdmId" = ANY($1::text[]))`,
    [Array.from(mdmLive)]
  );
  const doomed = res.rows.map((r) => r.id);
  let removed = 0;
  for (let i = 0; i < doomed.length; i += 500) {
    const chunk = doomed.slice(i, i + 500);
    const res = await db.query(`DELETE FROM "TelegramLead" WHERE id = ANY($1::text[])`, [chunk]);
    removed += res.rowCount ?? 0;
  }
  return removed;
}

async function loginToMdm(apiUrl: string): Promise<string> {
  const user = process.env.TELE_CRM_ADMIN_USER;
  const pass = process.env.TELE_CRM_ADMIN_PASSWORD;
  if (!user || !pass) throw new Error("MISSING_CREDENTIALS");
  const res = await fetch(`${apiUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: user, password: pass }),
  });
  const bodyFull = await res.text().catch(() => "");
  let data: { token?: { access_token?: string }; access_token?: string } = {};
  try {
    data = JSON.parse(bodyFull);
  } catch {
    data = {};
  }
  const token = data?.token?.access_token || data?.access_token;
  if (!res.ok || !token) throw new Error(`MDM_LOGIN_FAILED status=${res.status} body=${bodyFull.slice(0, 120)} (user=${user ? user : "unset"} pwlen=${pass ? pass.length : 0})`);
  return token as string;
}

async function fetchAllLeadsViaApi(apiUrl: string, token: string): Promise<LeadRow[]> {
  const rows: LeadRow[] = [];
  const pageSize = 1000;
  let page = 1;
  for (;;) {
    const res = await fetch(`${apiUrl}/api/leads?page=${page}&page_size=${pageSize}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) throw new Error(`MDM /api/leads failed (${res.status})`);
    const data = (await res.json()) as { items?: Record<string, unknown>[]; pages?: number };
    const items: Record<string, unknown>[] = data?.items || [];
    for (const it of items) {
      rows.push({
        mdm_id: String(it.id ?? ""),
        telegram_user_id: String(it.telegram_user_id ?? ""),
        access_hash: (it.access_hash as string) || (it.accessHash as string) || null,
        first_name: (it.first_name as string) || null,
        last_name: (it.last_name as string) || null,
        username: (it.username as string) || null,
        phone: (it.phone as string) || null,
        has_phone: !!(it.has_phone as boolean),
        status: (it.status as string) || "new",
        lead_score: Number(it.lead_score ?? 0),
        last_active: (it.last_active as string) || null,
        telegram_contact_status: (it.telegram_contact_status as string) || null,
        company_group_status: (it.company_group_status as string) || null,
        tags: Array.isArray(it.tags) ? it.tags.map((t) => String((t as { name?: unknown }).name)).filter(Boolean).join(", ") : (it.tags as string) || null,
        source_groups: Array.isArray(it.source_groups) ? it.source_groups.filter(Boolean).map(String).join(", ") : (it.source_groups as string) || null,
      });
    }
    const pages = Number(data?.pages ?? 1);
    if (page >= pages || items.length === 0) break;
    page++;
  }
  return rows;
}

export async function POST(req: NextRequest) {
  try {
    const session = getAdminSession(req);
    if (!session || session.type !== "admin") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const dbUrl = process.env.DATABASE_URL;
    if (!dbUrl) {
      return NextResponse.json({ error: "DATABASE_URL is not configured" }, { status: 500 });
    }
    const db = new Pool({ connectionString: dbUrl, connectionTimeoutMillis: 8000, max: 2 });

    const mdmUrl = process.env.TELE_CRM_DATABASE_URL;
    const apiUrl = (process.env.TELE_CRM_API_URL || "").replace(/\/$/, "");
    const now = Date.now();

    try {
      if (mdmUrl) {
        // ---------- DB mode ----------
        const mdm = new Pool({ connectionString: mdmUrl, connectionTimeoutMillis: 8000, max: 2 });
        try {
          const { rows } = await mdm.query(`
            SELECT
              l.id AS mdm_id, l.telegram_user_id::text AS telegram_user_id, l.access_hash,
              l.first_name, l.last_name, l.username, l.phone, l.has_phone,
              l.status, l.lead_score, l.last_active,
              l.telegram_contact_status, l.company_group_status,
              (SELECT string_agg(t.name, ', ' ORDER BY t.name)
                 FROM lead_tags lt JOIN tags t ON t.id = lt.tag_id
                WHERE lt.lead_id = l.id) AS tags,
              (SELECT string_agg(DISTINCT g.name, ', ')
                 FROM group_members gm JOIN telegram_groups g ON g.id = gm.group_id
                WHERE gm.lead_id = l.id) AS source_groups
            FROM leads l
          `);
          if (rows.length === 0) {
            return NextResponse.json({ synced: 0, created: 0, updated: 0, removed: 0, mode: "db" });
          }
          const mdmLive = new Set((await mdm.query(`SELECT id::text AS id FROM leads`)).rows.map((r: { id: string }) => r.id));
          const removed = await removeOrphans(db, mdmLive);
          const { created, updated } = await upsertIntoLuckyspin(db, rows as LeadRow[], { preserveAccessHash: false });
          return NextResponse.json({
            synced: rows.length, created, updated, removed,
            mode: "db", syncedAt: new Date().toISOString(), seconds: Math.round((Date.now() - now) / 1000),
          });
        } finally {
          await mdm.end();
          await db.end();
        }
      }

      if (apiUrl) {
        // ---------- API mode (through the tunnel) ----------
        const token = await loginToMdm(apiUrl);
        const rows = await fetchAllLeadsViaApi(apiUrl, token);
        if (rows.length === 0) {
          return NextResponse.json({ synced: 0, created: 0, updated: 0, removed: 0, mode: "api" });
        }
        const mdmLive = new Set(rows.map((r) => r.mdm_id!));
        const removed = await removeOrphans(db, mdmLive);
        const { created, updated } = await upsertIntoLuckyspin(db, rows, { preserveAccessHash: true });
        return NextResponse.json({
          synced: rows.length, created, updated, removed,
          mode: "api", syncedAt: new Date().toISOString(), seconds: Math.round((Date.now() - now) / 1000),
        });
      }

      return NextResponse.json(
        { error: "TELE_CRM_DATABASE_URL (or TELE_CRM_API_URL) is not configured on this deployment" },
        { status: 500 }
      );
    } finally {
      await db.end();
    }
  } catch (error) {
    console.error("Leads sync error:", error);
    const message = error instanceof Error ? error.message : "Unknown error";
    const friendly =
      message === "MISSING_CREDENTIALS"
        ? "Set TELE_CRM_ADMIN_USER and TELE_CRM_ADMIN_PASSWORD to sync through the MDM API."
        : message === "MDM_LOGIN_FAILED"
          ? "Could not log in to the MDM system — check TELE_CRM_ADMIN_USER / TELE_CRM_ADMIN_PASSWORD or that the MDM backend + tunnel are running."
          : /connect|ECONNREFUSED|ENOTFOUND|ETIMEDOUT|fetch failed|DNS/i.test(message)
            ? "MDM not reachable — start the MDM system (and tunnel), then try again."
            : "Sync failed: " + message;
    return NextResponse.json({ error: friendly }, { status: 500 });
  }
}
