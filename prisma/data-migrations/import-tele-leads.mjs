// One-time data migration: import legacy CRM leads (tele_crm Neon DB) into the
// luckyspin prod DB as table "TelegramLead". Read-only on the CRM side.
// Usage: node prisma/data-migrations/import-tele-leads.mjs <luckyspinEnvFile>
// Env file must contain NEONSG_DATABASE_URL (pooled) / NEONSG_DATABASE_URL_UNPOOLED
// and the CRM endpoint is derived from the same Neon host with database "tele_crm".
import { readFileSync } from "fs";

function loadEnv(file) {
  const env = {};
  for (const line of readFileSync(file, "utf8").split("\n")) {
    const m = line.match(/^([A-Z0-9_]+)="?([^"]*)"?$/);
    if (m) env[m[1]] = m[2];
  }
  return env;
}

const [envFile] = process.argv.slice(2);
if (!envFile) {
  console.error("usage: node prisma/data-migrations/import-tele-leads.mjs <envFileWithNEONSG>");
  process.exit(1);
}
const env = loadEnv(envFile);
if (!env.NEONSG_DATABASE_URL_UNPOOLED || !env.NEONSG_DATABASE_URL) {
  console.error("NEONSG_DATABASE_URL(_UNPOOLED) missing from env file");
  process.exit(1);
}

const { createRequire } = await import("module");
const { Client } = createRequire("/tmp/tele-read-leads/package.json")("pg");

function swapDb(url, db) {
  const i = url.lastIndexOf("/");
  return url.slice(0, i + 1) + db + (url.includes("?") ? "?" + url.split("?")[1] : "");
}

const LUCK_UNPOOLED = env.NEONSG_DATABASE_URL_UNPOOLED;
const LUCK_POOLED = env.NEONSG_DATABASE_URL;
const CRM = swapDb(env.NEONSG_DATABASE_URL, "tele_crm");

async function connectWithRetry(cfg, name) {
  for (let i = 1; i <= 4; i++) {
    const client = new Client({ ...cfg, connectionTimeoutMillis: 30000 });
    try {
      await client.connect();
      console.log(`connected: ${name} (attempt ${i})`);
      return client;
    } catch (e) {
      if (i === 4) throw e;
      await client.end().catch(() => {});
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
}

async function main() {
  // 1) Read all leads from tele_crm (read-only)
  const crm = await connectWithRetry({ connectionString: CRM }, "tele_crm");
  const rows = (
    await crm.query(
      `SELECT telegram_user_id, first_name, last_name, username, phone, status, created_at
       FROM leads ORDER BY telegram_user_id`
    )
  ).rows;
  await crm.end();
  console.log(`fetched ${rows.length} leads from tele_crm`);

  // 2) Create the additive table on luckyspin prod (idempotent)
  const luck = await connectWithRetry({ connectionString: LUCK_UNPOOLED }, "luckyspin prod (DDL)");
  await luck.query(`
    CREATE TABLE IF NOT EXISTS "TelegramLead" (
      "id"             TEXT PRIMARY KEY,
      "telegramUserId" TEXT NOT NULL UNIQUE,
      "firstName"      TEXT,
      "lastName"       TEXT,
      "username"       TEXT,
      "phone"          TEXT,
      "status"         TEXT NOT NULL DEFAULT 'new',
      "createdAt"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // 3) Batch upsert over the pooler (idempotent; stable id tl-<telegram_user_id>)
  await luck.end();
  const pool = await connectWithRetry({ connectionString: LUCK_POOLED }, "luckyspin prod (pool)");
  const CHUNK = 100;
  let done = 0;
  for (let i = 0; i < rows.length; i += CHUNK) {
    const chunk = rows.slice(i, i + CHUNK);
    const values = [];
    const params = [];
    chunk.forEach((r, j) => {
      const b = j * 9;
      values.push(
        `($${b + 1}, $${b + 2}, $${b + 3}, $${b + 4}, $${b + 5}, $${b + 6}, $${b + 7}, $${b + 8}, $${b + 9})`
      );
      params.push(
        `tl-${r.telegram_user_id}`,
        String(r.telegram_user_id),
        r.first_name ?? null,
        r.last_name ?? null,
        r.username ?? null,
        r.phone ?? null,
        r.status ?? "new",
        r.created_at ?? new Date(),
        r.created_at ?? new Date()
      );
    });
    const res = await pool.query(
      `INSERT INTO "TelegramLead"
         ("id","telegramUserId","firstName","lastName","username","phone","status","createdAt","updatedAt")
       VALUES ${values.join(",")}
       ON CONFLICT ("telegramUserId") DO NOTHING`,
      params
    );
    done += res.rowCount ?? 0;
    if ((i / CHUNK) % 10 === 0) console.log(`progress: ${i + chunk.length}/${rows.length}`);
  }
  console.log(`upserted rows (inserted): ${done}/${rows.length}`);

  const final = await pool.query(
    `SELECT count(*)::int AS n, count(DISTINCT "telegramUserId")::int AS uniq FROM "TelegramLead"`
  );
  console.log("final table state:", JSON.stringify(final.rows[0]));
  await pool.end();
  console.log("done");
}

main().catch((e) => {
  console.error("ERROR:", e.message);
  process.exit(1);
});
