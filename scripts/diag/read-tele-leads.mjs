#!/usr/bin/env node
// diag: inspect tele_crm leads (read-only) + luckyspin prod DB for telegram_lead table.
// Reads creds from env files given as args; prints ONLY data (never credentials).
//   node scripts/diag/read-tele-leads.mjs <crmEnvFile> <luckyspinEnvFile>
import { readFileSync } from "fs";

function loadEnv(file) {
  const env = {};
  for (const line of readFileSync(file, "utf8").split("\n")) {
    const m = line.match(/^([A-Z0-9_]+)="?([^"]*)"?$/);
    if (m) env[m[1]] = m[2];
  }
  return env;
}

const [crmEnvFile, luckyspinEnvFile] = process.argv.slice(2);
const crm = loadEnv(crmEnvFile);
const luck = loadEnv(luckyspinEnvFile);

const { createRequire } = await import("module");
const { Client } = createRequire("/tmp/tele-read-leads/package.json")("pg"); // pg installed in isolated temp dir

async function connectWithRetry(cfg, name) {
  for (let i = 1; i <= 3; i++) {
    const client = new Client({ ...cfg, connectionTimeoutMillis: 30000 });
    try {
      await client.connect();
      console.log(`connected: ${name} (attempt ${i})`);
      return client;
    } catch (e) {
      console.log(`connect failed: ${name} attempt ${i}: ${e.message}`);
      await client.end().catch(() => {});
      if (i === 3) throw e;
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
}

async function main() {
  // 1) CRM leads
  const crmClient = await connectWithRetry({ connectionString: crm.CRM_DATABASE_URL }, "tele_crm");
  const counts = await crmClient.query("SELECT status, count(*)::int AS n FROM leads GROUP BY status ORDER BY n DESC");
  const total = await crmClient.query("SELECT count(*)::int AS n FROM leads");
  const cols = await crmClient.query(
    `SELECT column_name, data_type FROM information_schema.columns WHERE table_name='leads' ORDER BY ordinal_position`
  );
  console.log("== tele_crm.leads ==");
  console.log("total:", total.rows[0].n);
  console.log("by status:", JSON.stringify(counts.rows));
  console.log("columns:", cols.rows.map((r) => `${r.column_name}(${r.data_type})`).join(", "));
  const sample = await crmClient.query(
    `SELECT telegram_user_id, first_name, last_name, username, phone, status, created_at
     FROM leads ORDER BY created_at DESC LIMIT 3`
  );
  console.log("sample (newest 3):", JSON.stringify(sample.rows, null, 1));
  const groups = await crmClient.query(
    `SELECT g.name, count(sgl.lead_id)::int AS n
     FROM source_group_leads sgl JOIN groups g ON g.id = sgl.group_id
     GROUP BY g.name ORDER BY n DESC LIMIT 10`
  );
  console.log("source groups (top, may fail if tables differ):", JSON.stringify(groups.rows || []));
  await crmClient.end();

  // 2) luckyspin prod DB — does telegram_lead exist?
  const luckClient = await connectWithRetry({ connectionString: luck.NEONSG_DATABASE_URL }, "luckyspin prod");
  const t = await luckClient.query(
    `SELECT table_name FROM information_schema.tables
     WHERE table_schema='public' AND table_name LIKE 'telegram%'`
  );
  console.log("== luckyspin prod telegram tables ==", JSON.stringify(t.rows));
  await luckClient.end();
  console.log("done");
}

main().catch((e) => {
  console.error("ERROR:", e.message);
  process.exit(1);
});
