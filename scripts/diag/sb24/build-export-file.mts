// Generates the Excel workbook through the EXACT same builder the browser
// export uses, from the same live data, so we can verify the file directly.
// Relative imports only: tsconfig includes **/*.mts, so Vercel's production
// typecheck compiles this file too — absolute local paths break the remote
// build ("Cannot find module '/Users/…'"), and "@/…" aliases don't resolve
// under plain tsx. Relative paths work for both.
import { prisma } from "../../../src/lib/prisma";
import { decryptSecret } from "../../../src/lib/sb24/crypto";
import { buildDailyWorkbook, fmtKhmerTime } from "../../../src/lib/sb24/sheet-builder";
import { TEAM_BANK_IN } from "../../../src/lib/sb24/teams";

async function main() {
  const s = await prisma.sB24AgentSession.findFirst({ where: { status: "ACTIVE" }, orderBy: { lastUsedAt: "desc" } });
  if (!s) { console.log("no active session — log in via the page first"); process.exit(1); }
  const cfg = await prisma.sB24Config.findUnique({ where: { team: s.team } });
  const state = JSON.parse(decryptSecret(s.providerState!));
  const origin = new URL(cfg!.serverUrl as string).origin;
  const hdr = { cookie: state.cookieHeader };
  const date = process.argv[2] || new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);

  // pages of child transactions
  let rows: any[] = []; let start = 0; let total = 0;
  for (let p = 0; p < 200; p++) {
    const r = await (await fetch(`${origin}/bff/api/transaction/getChildTransactions?draw=1&start=${start}&length=100&start_date=${date}&end_date=${date}`, { headers: hdr })).json();
    if (Array.isArray(r.data)) rows = rows.concat(r.data);
    total = Math.max(r.recordsTotal ?? 0, r.recordsFiltered ?? 0);
    start += Array.isArray(r.data) ? r.data.length : 0;
    if (!Array.isArray(r.data) || r.data.length < 100 || start >= total) break;
  }
  const cur: any = await (await fetch(`${origin}/bff/api/currency/getOwnCurrencies`, { headers: hdr })).json();
  const currencies = cur?.data ?? [];

  // aggregate per account (mirrors ledger-service)
  const byAcc = new Map<string, { name: string | null; firstTime: string | null; depUsd: number; depKhr: number; wdUsd: number; wdKhr: number; channels: Set<string> }>();
  for (const raw of rows) {
    if (!raw || typeof raw !== "object") continue;
    const acct = typeof raw.account === "object" && raw.account !== null ? (raw.account as any) : null;
    const username = acct?.user?.username ?? acct?.username ?? "";
    if (!username) continue;
    const curName = typeof raw.currency === "object" && raw.currency !== null ? String((raw.currency as any).name) : String(raw.currency ?? "");
    const isDep = raw.transType === "D";
    const isWd = raw.transType === "W";
    if (!isDep && !isWd) continue;
    const amt = typeof raw.amount === "number" ? raw.amount : null;
    if (amt == null) continue;
    const bag = byAcc.get(username) ?? { name: null, firstTime: null, depUsd: 0, depKhr: 0, wdUsd: 0, wdKhr: 0, channels: new Set<string>() };
    byAcc.set(username, bag);
    if (curName.toUpperCase() === "KHR") { if (isDep) bag.depKhr += Math.round(amt * 1000); else bag.wdKhr += Math.round(amt * 1000); }
    else if (curName.toUpperCase() === "USD") { if (isDep) bag.depUsd += Math.round(amt * 100); else bag.wdUsd += Math.round(amt * 100); }
    if (raw.createdAt && (!bag.firstTime || raw.createdAt < bag.firstTime)) bag.firstTime = raw.createdAt;
  }
  const ledgerMod: any = await import("../../../src/lib/sb24/ledger-service");
  const names: Map<string, string> = await ledgerMod.lookupLocalNames([...byAcc.keys()]);
  // verification snapshot (saved record, if any)
  const key = `${s.team}:${s.agentUsername}:${date}T00:00..${date}T23:59`;
  const rec = await prisma.sB24Verification.findUnique({ where: { team_agentUsername_reportKey: { team: s.team as never, agentUsername: s.agentUsername, reportKey: key } } });

  const fmtUsd = (c: number | null) => (c == null ? "" : (c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  const fmtKhr = (r: number | null) => (r == null ? "" : `${Math.round(r).toLocaleString("en-US")}៛`);
  const fmtUsdBlank = ""; const fmtKhrBlank = "";
  const verification: any = rec ? {
    usd: [
      { label: "លុយម៉ាស៉ីនបើក", value: fmtUsd(rec.systemOpeningUsd), kind: "input" as const },
      { label: "លុយម៉ាស៉ីនបិទ", value: fmtUsd(rec.systemClosingUsd), kind: "input" as const },
      { label: "លុយម៉ាស៉ីន ចំនេញខាត", value: fmtUsd(rec.calculatedUsd), kind: "value" as const },
      { label: "លុប្រូម៉ូសិន / លុយទឹក", value: fmtUsd(rec.adjustmentUsd), kind: "input" as const },
      { label: "លុយរបាយការណ៍", value: fmtUsd(rec.reportAmountUsd), kind: "value" as const },
      { label: "លុយម៉ាស៉ីន ចំនេញខាត សរុប", value: fmtUsd(rec.calculatedUsd), kind: "final" as const },
      { label: "ផ្ទៀងផ្ទាត់", value: "", kind: "result" as const, statusLabel: rec.status === "MATCHED" ? "ត្រឹមត្រូវ" : rec.status === "MISMATCH" ? "មិនត្រូវគ្នា" : "រង់ចាំផ្ទៀងផ្ទាត់" },
    ],
    khr: [
      { label: "លុយម៉ាស៉ីនបើក", value: fmtKhr(rec.systemOpeningKhr), kind: "input" as const },
      { label: "លុយម៉ាស៉ីនបិទ", value: fmtKhr(rec.systemClosingKhr), kind: "input" as const },
      { label: "លុយម៉ាស៉ីន ចំនេញខាត", value: fmtKhr(rec.calculatedKhr), kind: "value" as const },
      { label: "លុប្រូម៉ូសិន / លុយទឹក", value: fmtKhr(rec.adjustmentKhr), kind: "input" as const },
      { label: "លុយរបាយការណ៍", value: fmtKhr(rec.reportAmountKhr), kind: "value" as const },
      { label: "លុយម៉ាស៉ីន ចំនេញខាត សរុប", value: fmtKhr(rec.calculatedKhr), kind: "final" as const },
      { label: "ផ្ទៀងផ្ទាត់", value: fmtKhr(rec.verificationDiffKhr), kind: "result" as const, statusLabel: rec.status === "MATCHED" ? "ត្រឹមត្រូវ" : rec.status === "MISMATCH" ? "មិនត្រូវគ្នា" : "រង់ចាំផ្ទៀងផ្ទាត់" },
    ],
    bank: [
      { label: "ចំនួន USD", value: fmtUsd(rec.bankAmountUsd), kind: "input" as const },
      { label: "ចំនួន KHR", value: fmtKhr(rec.bankAmountKhr), kind: "input" as const },
      { label: "Extra Balance", value: fmtKhr(rec.bankExtraKhr), kind: "input" as const },
    ],
    settle: [
      { label: "ចាញ់ / ឈ្នះ", value: (rec.settleType as string) === "WIN" ? "ឈ្នះ" : (rec.settleType as string) === "LOSE" ? "ចាញ់" : "", kind: "input" as const },
      { label: "ចំនួន USD", value: fmtUsd(rec.settleUsd), kind: "input" as const },
      { label: "ចំនួន KHR", value: fmtKhr(rec.settleKhr), kind: "input" as const },
    ],
    savedAt: rec.updatedAt.toISOString(),
  } : {
    usd: [
      { label: "លុយម៉ាស៉ីនបើក", value: "", kind: "input" as const },
      { label: "លុយម៉ាស៉ីនបិទ", value: "", kind: "input" as const },
      { label: "លុយម៉ាស៉ីន ចំនេញខាត", value: "", kind: "value" as const },
      { label: "លុប្រូម៉ូសិន / លុយទឹក", value: "", kind: "input" as const },
      { label: "លុយរបាយការណ៍", value: "", kind: "value" as const },
      { label: "លុយម៉ាស៉ីន ចំនេញខាត សរុប", value: "", kind: "final" as const },
      { label: "ផ្ទៀងផ្ទាត់", value: "", kind: "result" as const, statusLabel: "រង់ចាំផ្ទៀងផ្ទាត់" },
    ],
    khr: [
      { label: "លុយម៉ាស៉ីនបើក", value: "", kind: "input" as const },
      { label: "លុយម៉ាស៉ីនបិទ", value: "", kind: "input" as const },
      { label: "លុយម៉ាស៉ីន ចំនេញខាត", value: "", kind: "value" as const },
      { label: "លុប្រូម៉ូសិន / លុយទឹក", value: "", kind: "input" as const },
      { label: "លុយរបាយការណ៍", value: "", kind: "value" as const },
      { label: "លុយម៉ាស៉ីន ចំនេញខាត សរុប", value: "", kind: "final" as const },
      { label: "ផ្ទៀងផ្ទាត់", value: "", kind: "result" as const, statusLabel: "រង់ចាំផ្ទៀងផ្ទាត់" },
    ],
    bank: [
      { label: "ចំនួន USD", value: "", kind: "input" as const },
      { label: "ចំនួន KHR", value: "", kind: "input" as const },
      { label: "Extra Balance", value: "", kind: "input" as const },
    ],
    settle: [
      { label: "ចាញ់ / ឈ្នះ", value: "", kind: "input" as const },
      { label: "ចំនួន USD", value: "", kind: "input" as const },
      { label: "ចំនួន KHR", value: "", kind: "input" as const },
    ],
    savedAt: null,
  };

  const accountRows = [...byAcc.entries()].map(([acc, b]) => ({
    account: acc,
    name: (names as Map<string, string>).get(acc) ?? null,
    bankIn: TEAM_BANK_IN[s.team] ?? "",
    firstTime: b.firstTime,
    deposit: { USD: b.depUsd ? b.depUsd / 100 : null, KHR: b.depKhr ? b.depKhr / 1000 : null },
    withdraw: { USD: b.wdUsd ? b.wdUsd / 100 : null, KHR: b.wdKhr ? b.wdKhr / 1000 : null },
    net: {
      USD: b.depUsd || b.wdUsd ? Math.round((b.depUsd - b.wdUsd) * 1) / 100 : null,
      KHR: b.depKhr || b.wdKhr ? Math.round(((b.depKhr - b.wdKhr) / 1000) * 1000) / 1000 : null,
    },
    channels: [],
    promotion: null,
  }));
  const depU = accountRows.reduce((a, r) => a + (r.deposit.USD ?? 0), 0);
  const wdU = accountRows.reduce((a, r) => a + (r.withdraw.USD ?? 0), 0);
  const depK = accountRows.reduce((a, r) => a + (r.deposit.KHR ?? 0), 0);
  const wdK = accountRows.reduce((a, r) => a + (r.withdraw.KHR ?? 0), 0);

  const buf = await buildDailyWorkbook({
    report: { title: "របាយការណ៍ចំណូលប្រចាំថ្ងៃ", team: s.team, agentUsername: s.agentUsername },
    rows: accountRows,
    rangeLabel: `${date} 00:00 → ${date} 23:59`,
    verification,
    screenTotals: { deposit: { USD: depU, KHR: depK }, withdraw: { USD: wdU, KHR: wdK }, net: { USD: depU - wdU, KHR: depK - wdK }, promotion: 0 },
    hasFilters: false,
  });
  const fs = await import("fs");
  fs.writeFileSync("/tmp/sb24-export-test.xlsx", Buffer.from(buf));
  console.log(`written: /tmp/sb24-export-test.xlsx (${rows.length} provider tx, ${byAcc.size} accounts, date ${date})`);
  await prisma.$disconnect();
}
main().catch((e) => { console.log("ERR", e.message); process.exit(1); });
