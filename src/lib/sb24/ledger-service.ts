// SB24 Daily Ledger service — builds the Excel-style របាយការណ៍ចំណូលប្រចាំថ្ងៃ
// from verified provider data. Aggregation model: DETAIL BY TIME — one row per
// provider transaction (NOT summarized per customer account); deposit/withdraw
// bucketed by the provider's currency; net = deposit − withdrawal per currency
// (cash-flow semantics — explicitly NOT business profit).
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
  /** Provider transaction id (stable key for manual Promotion entries). */
  txId: string | null;
  account: string; // Account ID (provider username)
  name: string | null; // provider downline accountInfo (portal Account Info)
  /** Team's collection bank (user rule): ABA for KING88, ACLEDA for SKY24/B88. */
  bankIn: string;
  firstTime: string | null; // ISO UTC
  lastTime: string | null;
  deposit: { USD: number | null; KHR: number | null };
  withdraw: { USD: number | null; KHR: number | null };
  net: { USD: number | null; KHR: number | null };
  promotion: number | null; // manual KHR entry (លុយថែម) attached by the caller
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
/**
 * Reserved key for the manual លុយទឹក (water-money) row appended to every
 * ledger: not a provider transaction — only its Promotion amount is
 * entered. Persisted in SB24Promotion under this txId (team + agent scope).
 */
export const WATER_TX_ID = "__WATER__";

// Provider downline names are supplied by the caller (client.fetchDownlineNames:
// username → accountInfo, the partner portal's own per-account info). Blank
// when the provider has none — never invented, never filled from the CRM.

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

export interface LedgerTx {
  id?: string;
  values: Record<string, string | number | null>;
}

/**
 * Detail ledger: one row per provider transaction (detail by time, NOT
 * summarized by account). A D row fills the deposit columns, a W row the
 * withdraw columns; net = deposit − withdrawal of that single movement
 * (signed, cash-flow semantics — explicitly NOT business profit). Totals are
 * computed over the whole report and therefore equal the per-account sums.
 */
export function buildLedgerFromTransactions(
  txRows: LedgerTx[],
  currencies: { id: number; name: string; exchangeRate?: number | null }[],
  localNames: Map<string, string>,
  bankIn: string = ""
): { rows: LedgerRow[]; totals: LedgerRow; fxRateUsed: LedgerReport["fxRateUsed"] } {
  void currencies;

  const rows: LedgerRow[] = [];
  let tDepUsd = 0, tDepKhr = 0, tWdUsd = 0, tWdKhr = 0, tNetUsd = 0, tNetKhr = 0;

  for (const tx of txRows) {
    const v = tx.values;
    const account = String(v.account ?? "");
    if (!account) continue;
    const currency = String(v.currency ?? "");
    const created = String(v.created_at ?? "");

    // amounts for this row: D/W in by-time mode (explicit columns), amount in day mode
    const deps: number[] = typeof v.deposit === "number" ? [v.deposit] : typeof v.amount === "number" && v.type === "DEPOSIT" ? [v.amount] : [];
    const wds: number[] = typeof v.withdraw === "number" ? [v.withdraw] : typeof v.amount === "number" && v.type === "WITHDRAWAL" ? [v.amount] : [];
    if (deps.length + wds.length === 0) continue; // missing amount → row not counted

    const dep = new MoneyBucket();
    const wd = new MoneyBucket();
    for (const a of deps) dep.add(a, currency);
    for (const a of wds) wd.add(a, currency);

    const depUsd = dep.usdValue();
    const wdUsd = wd.usdValue();
    const depKhr = dep.khrOrNull();
    const wdKhr = wd.khrOrNull();
    const netUsd = depUsd === null && wdUsd === null ? null : Math.round(((depUsd ?? 0) - (wdUsd ?? 0)) * 100) / 100;
    const netKhr = depKhr === null && wdKhr === null ? null : Math.round(((dep.khr - wd.khr) / 1000) * 1000) / 1000;

    rows.push({
      txId: tx.id ?? null,
      account,
      name: localNames.get(account) ?? null,
      bankIn,
      firstTime: created || null,
      lastTime: created || null,
      deposit: { USD: depUsd, KHR: depKhr },
      withdraw: { USD: wdUsd, KHR: wdKhr },
      net: { USD: netUsd, KHR: netKhr },
      promotion: null, // manual KHR entry attached by the caller
      txCount: 1,
      channels: [],
    });

    tDepUsd += depUsd ?? 0;
    tDepKhr += depKhr ?? 0;
    tWdUsd += wdUsd ?? 0;
    tWdKhr += wdKhr ?? 0;
    tNetUsd += netUsd ?? 0;
    tNetKhr += netKhr ?? 0;
  }

  // default order: Time ascending (provider order is not chronological;
  // timestamps are "YYYY-MM-DD HH:mm:ss" so lexical sort is exact). Rows
  // without a timestamp go last, keeping their relative order.
  rows.sort((a, b) => {
    const ta = a.firstTime ?? "";
    const tb = b.firstTime ?? "";
    if (ta === tb) return 0;
    if (ta === "") return 1;
    if (tb === "") return -1;
    return ta < tb ? -1 : 1;
  });

  const total: LedgerRow = {
    txId: null,
    account: "TOTAL",
    name: null,
    bankIn,
    firstTime: null,
    lastTime: null,
    deposit: { USD: tDepUsd === 0 ? null : tDepUsd, KHR: tDepKhr === 0 ? null : tDepKhr },
    withdraw: { USD: tWdUsd === 0 ? null : tWdUsd, KHR: tWdKhr === 0 ? null : tWdKhr },
    net: { USD: tNetUsd === 0 ? null : tNetUsd, KHR: tNetKhr === 0 ? null : tNetKhr },
    promotion: null, // manual entries live per-row; totals follow the rows
    txCount: rows.length,
    channels: [],
  };

  return { rows, totals: total, fxRateUsed: null };
}

export { REPORT_PAGE_SIZE };
