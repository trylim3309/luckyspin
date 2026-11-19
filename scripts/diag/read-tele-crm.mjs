#!/usr/bin/env node
// diag: try connecting to the tele_crm database on the luckyspin Neon cluster (read-only).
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

const [, luckyspinEnvFile] = process.argv.slice(2);
const luck = loadEnv(luckyspinEnvFile);
const { createRequire } = await import("module");
const { Client } = createRequire("/tmp/tele-read-leads/package.json")("pg");

function swapDb(url, db) {
  const i = url.lastIndexOf("/");
  return url.slice(0, i + 1) + db + (url.includes("?") ? "?" + url.split("?")[1] : "");
}

async function connectWithRetry(cfg, name) {
  for (let i = 1; i <= 3; i++) {
    const client = new Client({ ...cfg, connectionTimeoutMillis: 30000 });
    try {
      await client.connect();
      console.log(`connected: ${name} (attempt ${i})`);
      return client;
    } catch (e) {
      console.log(`connect failed: ${name} attempt ${i}: ${e.message.slice(0, 80)}`);
      await client.end().catch(() => {});
      if (i === 3) throw e;
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
}

const bases = [luck.NEONSG_DATABASE_URL_UNPOOLED, luck.NEONSG_DATABASE_URL];
const dbs = ["tele_crm", "tele-crm"];
for (const base of bases) {
  for (const db of dbs) {
    const url = swapDb(base, db);
    try {
      const c = await connectWithRetry({ connectionString: url }, `${db} @ ${url.split("@")[1].split("/")[0]}`);
      const t = await c.query(
        `SELECT table_name FROM information_schema.tables WHERE table_schema='public' ORDER BY 1`
      );
      console.log("tables:", JSON.stringify(t.rows.map((r) => r.table_name)));
      let leads = [];
      try {
        leads = (await c.query("SELECT count(*)::int AS n FROM leads")).rows;
        const st = (await c.query("SELECT status, count(*)::int AS n FROM leads GROUP BY status ORDER BY n DESC")).rows;
        console.log("leads total:", JSON.stringify(leads), "by status:", JSON.stringify(st));
        const s3 = (await c.query("SELECT telegram_user_id, first_name, last_name, username, phone, status, created_at FROM leads ORDER BY created_at DESC LIMIT 3")).rows;
        console.log("sample:", JSON.stringify(s3));
      } catch (e) {
        console.log("leads query failed:", e.message.slice(0, 80));
      }
      await c.end();
      console.log("SUCCESS endpoint:", bases.indexOf(base) === 0 ? "unpooled" : "pooled", "db:", db);
    } catch (e) {
      console.log(`no luck with ${db} on ${bases.indexOf(base) === 0 ? "unpooled" : "pooled"}`);
    }
  }
}
console.log("done");
