// Sync the MDM (tele_crm) leads database into LUCKYSPIN PRODUCTION (Neon).
// Run from the Mac (the only host that can see MDM):
//   npm run leads:sync
// Source: MDM local Postgres (TELE_CRM_DATABASE_URL).
// Target: luckyspin prod Neon (NEONSG_DATABASE_URL from .env.neonsg).
// Same upsert/deletion logic as the app's Sync-from-MDM route, as a script,
// so production leads stay fresh without an MDM tunnel.

import { Pool } from "pg";
import { readFileSync } from "fs";
import { resolve } from "path";

const ROOT = resolve(import.meta.dirname, "..");

function fromEnvFile(file: string, key: string): string {
  const text = readFileSync(file, "utf8");
  const m = text.match(new RegExp(`^${key}=(.*)$`, "m"));
  return m ? m[1].replace(/^"|"$/g, "").trim() : "";
}

const TELE_URL =
  process.env.TELE_CRM_DATABASE_URL ||
  fromEnvFile(resolve(ROOT, ".env.development.local"), "TELE_CRM_DATABASE_URL");
const PROD_URL =
  process.env.PROD_DATABASE_URL ||
  fromEnvFile(resolve(ROOT, ".env.neonsg"), "NEONSG_DATABASE_URL");

if (!TELE_URL || !PROD_URL) {
  console.error("✗ Missing TELE_CRM_DATABASE_URL or NEONSG_DATABASE_URL");
  process.exit(1);
}
// Guard: the target must be a Neon host, never a local DB
if (!/neon\.tech|aws\.|ap-southeast/i.test(PROD_URL)) {
  console.error("✗ PROD target does not look like Neon — refusing to write");
  process.exit(1);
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

const mdm = new Pool({ connectionString: TELE_URL, connectionTimeoutMillis: 8000, max: 2 });
const db = new Pool({ connectionString: PROD_URL, connectionTimeoutMillis: 15000, max: 2 });
const now = Date.now();

const cuid = () =>
  "c" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

async function main() {
try {
  // Prod schema must be migrated (see the deploy notes)
  await db.query(`SELECT "telegramUserId", "mdmId" FROM "TelegramLead" LIMIT 1`);

  const { rows } = await mdm.query(SYNC_SQL);
  console.log(`MDM leads: ${rows.length}`);
  if (rows.length === 0) {
    console.log("Nothing to sync.");
  } else {
    // Deletion pass: luckyspin rows linked to MDM but no longer in MDM.
    // Legacy rows (mdmId IS NULL) are untouched.
    const mdmLive = new Set((await mdm.query(`SELECT id::text AS id FROM leads`)).rows.map((r: any) => r.id));
    const doomed = (await db.query(
      `SELECT id FROM "TelegramLead" WHERE "mdmId" IS NOT NULL AND NOT ("mdmId" = ANY($1::text[]))`,
      [Array.from(mdmLive)]
    )).rows.map((r: any) => r.id);
    let removed = 0;
    for (let i = 0; i < doomed.length; i += 500) {
      const chunk = doomed.slice(i, i + 500);
      const res = await db.query(`DELETE FROM "TelegramLead" WHERE id = ANY($1::text[])`, [chunk]);
      removed += res.rowCount ?? 0;
    }
    console.log(`Orphans removed: ${removed}`);

    // Batched upserts (500 rows/chunk)
    const chunkSize = 500;
    let created = 0;
    let updated = 0;
    for (let start = 0; start < rows.length; start += chunkSize) {
      const chunk = rows.slice(start, start + chunkSize);
      const params: unknown[] = [];
      const tuples = chunk.map((r: any) => {
        const vals = [
          cuid(), r.mdm_id || null, String(r.telegram_user_id),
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
        .map((c) => `"${c}" = EXCLUDED."${c}"`)
        .join(", ");
      const res = await db.query(
        `INSERT INTO "TelegramLead" (${COLS.map((c) => `"${c}"`).join(",")})
         VALUES ${tuples.join(",")}
         ON CONFLICT ("telegramUserId") DO UPDATE SET ${updates}, "updatedAt" = NOW()
         RETURNING (xmax = 0) AS inserted`,
        params
      );
      for (const r of res.rows as { inserted: boolean }[]) {
        if (r.inserted) created++; else updated++;
      }
    }
    console.log(`✓ Done in ${Math.round((Date.now() - now) / 1000)}s — new: ${created}, updated: ${updated}, removed: ${removed}`);
  }
} catch (e) {
  console.error("✗ Sync failed:", e instanceof Error ? e.message.slice(0, 300) : e);
  process.exit(1);
} finally {
  await mdm.end();
  await db.end();
}
}
main();
