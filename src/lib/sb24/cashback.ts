// SB24 Cash Back tiers (user rule 2026-12-29): the tier ladder is applied to
// the cash-back amount AFTER the percentage math (raw = win/lose × pct/100).
// The Cash Back column shows the tier value for that computed amount —
// the number in each tier's range is what the account "shows" as cash back.
// Single source of truth for the page table, its totals, and the Excel export.
//
//   Computed (after %)     Cash Back shown
//   > 400,000              200,000
//   > 100,000 – 400,000    100,000
//   > 50,000 – 100,000      50,000
//   > 30,000 – 50,000       20,000
//   > 10,000 – 30,000       10,000
//   > 5,000 – 10,000         5,000
//   > 4,000 – 5,000          3,000
//   > 2,000 – 4,000          2,000
//   > 1,000 – 2,000          1,000
//   ≤ 1,000                  0

export interface CashBackTier {
  /** Inclusive lower bound of the computed cash-back amount for this tier. */
  min: number;
  /** The fixed cash-back amount shown for this tier. */
  amount: number;
}

export const CASH_BACK_TIERS: CashBackTier[] = [
  { min: 400_000, amount: 200_000 },
  { min: 100_000, amount: 100_000 },
  { min: 50_000, amount: 50_000 },
  { min: 30_000, amount: 20_000 },
  { min: 10_000, amount: 10_000 },
  { min: 5_000, amount: 5_000 },
  { min: 4_000, amount: 3_000 },
  { min: 2_000, amount: 2_000 },
  { min: 1_000, amount: 1_000 },
];

/**
 * Tier value for a computed cash-back amount (win/lose × pct/100) — the
 * largest tier whose lower bound the value reaches. ≤ 0 (account won the
 * win/lose) or below 1,000 → 0.
 */
export function cashBackFor(computed: number | null | undefined): number {
  if (computed == null || computed <= 0) return 0;
  for (const tier of CASH_BACK_TIERS) {
    if (computed >= tier.min) return tier.amount;
  }
  return 0;
}
