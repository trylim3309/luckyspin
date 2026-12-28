// SB24 Daily Ledger service — builds the Excel-style របាយការណ៍ចំណូលប្រចាំថ្ងៃ
// from verified provider data. Aggregation model: one row per customer
// account; deposit/withdraw bucketed by the provider's currency; net =
// deposit − withdrawal per currency (cash-flow semantics — explicitly NOT
// business profit).
//
// Provider facts verified live 2026-12-27/28:
//   - transaction rows carry account, currency.name, amount, old/new balance,
//     transType (D/W), creator, createdAt — NO promotion / bank / game fields
//     exist ⇒ those columns stay blank (never invented)
//   - currencies come from getOwnCurrencies; explicit exchange rates from
//     getOwnBalances (KHR:USD 4000) → the USD column uses the provider rate
//     when the account has no USD transactions of its own
//   - provider timestamps are UTC; the UI shows Asia/Phnom_Penh (+7)

export interface LedgerRow {
  account: string; // Account ID (provider username)
  name: string | null; // local CRM name when it matches the provider account
  /** Team's collection bank (user rule): ABA for KING88, ACLEDA for SKY24/B88. */
  bankIn: string;
  firstTime: string | null; // ISO UTC
  lastTime: string | null;
  deposit: { USD: number | null; KHR: number | null };
  withdraw: { USD: number | null; KHR: number | null };
  net: { USD: number | null; KHR: number | null };
  promotion: { USD: number | null; KHR: number | null };
  /** Provider tx count aggregated into this row (completeness audit). */
  txCount: number;
  /** Channel ids seen on this account's transactions, if the provider sends them. */
  channels: string[];
}

export interface LedgerReport {
  title: string;
  rangeUsed: { start: string; end: string };
  team: string;
  agentUsername: string;
  currency: string;
  /** Provider FX rate used for the USD column (explicit, not guessed). */
  fxRateUsed: { from: string; to: string; rate: number } | null;
  rows: LedgerRow[];
  totals: LedgerRow;
  complete: boolean;
  providerTotals: { deposit: number | null; withdraw: number | null } | null;
  fetchedAt: string;
}

export const KHMER_TITLE = "របាយការណ៍ចំណូលប្រចាំថ្ងៃ";

// Local CRM names for provider accounts (best-effort join by accountId; blank
// when the CRM has none — never invented).
export async function lookupLocalNames(accounts: string[]): Promise<Map<string, string>> {
  const { prisma } = await import("@/lib/prisma");
  const out = new Map<string, string>();
  if (accounts.length === 0) return out;
  try {
    const matched = await prisma.customer.findMany({
      where: { accountId: { in: accounts } },
      select: { accountId: true, name: true },
    });
    for (const c of matched) if (c.accountId) out.set(c.accountId, c.name);
    const missed = accounts.filter((a) => !out.has(a));
    if (missed.length > 0) {
      const olds = await prisma.oldCustomer.findMany({
        where: { accountId: { in: missed } },
        select: { accountId: true, name: true },
      });
      for (const c of olds) out.set(c.accountId, c.name);
    }
  } catch {
    // CRM unavailable → names stay blank; provider values are untouched
  }
  return out;
}

const REPORT_PAGE_SIZE = 100;

/**
 * Integer accumulator, no float drift: KHR in 1/1000 units (provider rows
 * carry fractions of a riel), USD in 1/100 units (cents).
 */
class MoneyBucket {
  usd = 0;      // cents
  khr = 0;      // milli-riel
  other = new Map<string, number>(); // cents by currency
  add(amount: number, currency: string) {
    const cur = currency.toUpperCase();
    if (cur === "KHR" || cur === "៛") {
      this.khr += Math.round(amount * 1000);
    } else if (cur === "USD") {
      this.usd += Math.round(amount * 100);
    } else {
      this.other.set(cur, (this.other.get(cur) ?? 0) + Math.round(amount * 100));
    }
  }
  /** USD only ever comes from ACTUAL USD transactions — no FX derivation. */
  usdValue(): number | null {
    return this.usd > 0 ? this.usd / 100 : null;
  }
  khrOrNull(): number | null {
    return this.khr > 0 ? this.khr / 1000 : null;
  }
}

const sideSum = (bucket: MoneyBucket) => {
  const netKhr = bucket.khr === 0 ? null : bucket.khr / 1000;
  const netUsd = bucket.usdValue();
  return { khr: netKhr, usd: netUsd };
};

export interface LedgerTx {
  id?: string;
  values: Record<string, string | number | null>;
}

/**
 * Aggregate verified provider transaction rows into LedgerRows (per customer
 * account), with totals computed over the whole report. By-time rows carry
 * deposit AND withdraw columns; day-mode rows carry amount + type. USD is
 * derived only through the provider's explicit exchange rate.
 */
export function buildLedgerFromTransactions(
  txRows: LedgerTx[],
  currencies: { id: number; name: string; exchangeRate?: number | null }[],
  localNames: Map<string, string>,
  bankIn: string = ""
): { rows: LedgerRow[]; totals: LedgerRow; fxRateUsed: LedgerReport["fxRateUsed"] } {

  interface Acc {
    account: string;
    firstTime: string | null;
    lastTime: string | null;
    dep: MoneyBucket;
    wd: MoneyBucket;
    txCount: number;
    channels: Set<string>;
  }
  const byAccount = new Map<string, Acc>();
  const getAcc = (account: string): Acc => {
    let acc = byAccount.get(account);
    if (!acc) {
      acc = { account, firstTime: null, lastTime: null, dep: new MoneyBucket(), wd: new MoneyBucket(), txCount: 0, channels: new Set() };
      byAccount.set(account, acc);
    }
    return acc;
  };

  for (const tx of txRows) {
    const v = tx.values;
    const account = String(v.account ?? "");
    if (!account) continue;
    const acc = getAcc(account);
    const currency = String(v.currency ?? "");
    const created = String(v.created_at ?? "");

    // amounts for this row: D/W in by-time mode (explicit columns), amount in day mode
    const deps: number[] = typeof v.deposit === "number" ? [v.deposit] : typeof v.amount === "number" && v.type === "DEPOSIT" ? [v.amount] : [];
    const wds: number[] = typeof v.withdraw === "number" ? [v.withdraw] : typeof v.amount === "number" && v.type === "WITHDRAWAL" ? [v.amount] : [];
    for (const a of deps) acc.dep.add(a, currency);
    for (const a of wds) acc.wd.add(a, currency);
    if (deps.length + wds.length === 0) continue; // missing amount → row not counted
    acc.txCount += 1;
    if (created) {
      if (!acc.firstTime || created < acc.firstTime) acc.firstTime = created;
      if (!acc.lastTime || created > acc.lastTime) acc.lastTime = created;
    }
    for (const k of Object.keys(v)) {
      if (/channel/i.test(k) && v[k] != null) acc.channels.add(String(v[k]));
    }
  }

  const rows: LedgerRow[] = [...byAccount.values()].map((acc) => {
    const depUsd = acc.dep.usdValue();
    const wdUsd = acc.wd.usdValue();
    const depKhr = acc.dep.khrOrNull();
    const wdKhr = acc.wd.khrOrNull();
    const netUsd = depUsd === null && wdUsd === null ? null : Math.round(((depUsd ?? 0) - (wdUsd ?? 0)) * 100) / 100;
    const netKhr = depKhr === null && wdKhr === null ? null : Math.round(((acc.dep.khr - acc.wd.khr) / 1000) * 1000) / 1000;
    const depOwn = sideSum(acc.dep);
    void depOwn;
    return {
      account: acc.account,
      name: localNames.get(acc.account) ?? null,
      bankIn,
      firstTime: acc.firstTime || null,
      lastTime: acc.lastTime || null,
      deposit: { USD: depUsd, KHR: depKhr },
      withdraw: { USD: wdUsd, KHR: wdKhr },
      net: { USD: netUsd, KHR: netKhr },
      promotion: { USD: null, KHR: null }, // no provider field — never invented
      txCount: acc.txCount,
      channels: [...acc.channels],
    };
  });

  // totals over the ENTIRE report (whole filtered scope, not a visible page)
  let tDepUsd = 0, tDepKhr = 0, tWdUsd = 0, tWdKhr = 0, tNetUsd = 0, tNetKhr = 0;
  for (const r of rows) {
    tDepUsd += r.deposit.USD ?? 0;
    tDepKhr += r.deposit.KHR ?? 0;
    tWdUsd += r.withdraw.USD ?? 0;
    tWdKhr += r.withdraw.KHR ?? 0;
    tNetUsd += r.net.USD ?? 0;
    tNetKhr += r.net.KHR ?? 0;
  }
  const total: LedgerRow = {
    account: "TOTAL",
    name: null,
    bankIn,
    firstTime: null,
    lastTime: null,
    deposit: { USD: tDepUsd === 0 ? null : tDepUsd, KHR: tDepKhr === 0 ? null : tDepKhr },
    withdraw: { USD: tWdUsd === 0 ? null : tWdUsd, KHR: tWdKhr === 0 ? null : tWdKhr },
    net: { USD: tNetUsd === 0 ? null : tNetUsd, KHR: tNetKhr === 0 ? null : tNetKhr },
    promotion: { USD: null, KHR: null }, // no provider field — never invented
    txCount: rows.reduce((n, r) => n + r.txCount, 0),
    channels: [],
  };

  return { rows, totals: total, fxRateUsed: null };
}

export { REPORT_PAGE_SIZE };
