// Pure calculation engine for the Report Checker page (របាយការណ៍ផ្ទៀងផ្ទាត់).
//
// Single source of truth for all money math. All amounts are stored and
// computed as integer hundredths to prevent floating-point errors.
// Currency: Cambodian riel (KHR, ៛) — the symbol trails the amount.

export const CURRENCY_SYMBOL = "៛";

export type WinLostType = "win" | "lost";

export interface CheckingInputs {
  oldBalance: string;
  winLostType: WinLostType;
  winLostAmount: string;
  extraMoney: string;
  /** លុយសល់ជាក់ស្តែង — actually counted remaining cash. */
  newBalance: string;
}

export interface CheckingResult {
  type: "shortage" | "surplus" | "balanced";
  label: string;
  amountCents: number;
  color: string;
}

// Hard input cap: 12 integer digits keeps every value comfortably
// below Number.MAX_SAFE_INTEGER, so no intermediate sum can overflow.
const MAX_INT_DIGITS = 12;

/**
 * Sanitizes keystrokes/pasted text for a currency input.
 * Whole-riel amounts: digits and one leading sign only — any decimal point
 * drops the fraction (pasted "500.50" becomes "500"). Tolerates pasted
 * thousands separators and currency symbols, and caps the integer part so
 * the parsed value can never overflow. Returns just the sign ("-") for a
 * sign-only partial state, which the field keeps while typing.
 */
export function sanitizeAmountInput(raw: string): string {
  // Tolerate pasted values with thousand separators / spaces / currency symbol.
  let s = raw.replace(/[,\s$៛]/g, "");

  const hasMinus = s.startsWith("-");
  const hasPlus = s.startsWith("+");
  if (hasMinus || hasPlus) s = s.slice(1);

  // Whole-riel: a decimal point ends the integer part for good.
  const dotIdx = s.indexOf(".");
  if (dotIdx !== -1) s = s.slice(0, dotIdx);
  s = s.replace(/\D/g, "");

  const intPart = s.slice(0, MAX_INT_DIGITS);
  if (intPart === "") return hasMinus ? "-" : "";
  return hasMinus ? `-${intPart}` : intPart;
}

/**
 * Parses a sanitized amount string to integer cents.
 * Returns null for invalid or sign-only values; the caller treats
 * null/empty as zero.
 */
export function parseToCents(raw: string): number | null {
  if (raw === "" || raw === "-") return null;
  if (!/^-?\d*\.?\d*$/.test(raw)) return null;

  const neg = raw.startsWith("-");
  const body = neg ? raw.slice(1) : raw;
  const [intPart = "", decPart = ""] = body.split(".");

  const cents = Number(intPart || "0") * 100 + Number(`${decPart}00`.slice(0, 2));
  if (!Number.isFinite(cents)) return null;

  return neg ? -cents : cents;
}

/** Signed win/lost cents: abs(amount), signed by the selected type —
 *  so a typed minus can never produce a double-negative. */
export function signedWinLostCents(rawAmount: string, type: WinLostType): number {
  const amountCents = Math.abs(parseToCents(rawAmount) ?? 0);
  return type === "win" ? amountCents : -amountCents;
}

/**
 * Final Balance = (Old Balance + Win/Lost + Extra Money) − New Balance.
 * The one place the business formula lives.
 */
export function computeFinalBalanceCents(inputs: CheckingInputs): number {
  const oldCents = parseToCents(inputs.oldBalance) ?? 0;
  const winLostCents = signedWinLostCents(inputs.winLostAmount, inputs.winLostType);
  const extraCents = parseToCents(inputs.extraMoney) ?? 0;
  const newCents = parseToCents(inputs.newBalance) ?? 0;

  const finalBalance = oldCents + winLostCents + extraCents - newCents;
  // Normalize -0 to 0.
  return Object.is(finalBalance, -0) ? 0 : finalBalance;
}

/**
 * Result conditions — exact business rules, do NOT reverse:
 *   final balance > 0 → បាត់លុយ (money shortage), < 0 → លើសលុយ (surplus), 0 → លុយត្រូវគ្នា.
 * The shortage/surplus amount is always the absolute final balance; the
 * final balance itself keeps its original sign (handled by formatting).
 */
export function getCheckingResult(finalBalanceCents: number): CheckingResult {
  if (finalBalanceCents > 0) {
    return { type: "shortage", label: "បាត់លុយ", amountCents: Math.abs(finalBalanceCents), color: "#FF707A" };
  }
  if (finalBalanceCents < 0) {
    return { type: "surplus", label: "លើសលុយ", amountCents: Math.abs(finalBalanceCents), color: "#4ADE80" };
  }
  return { type: "balanced", label: "លុយត្រូវគ្នា", amountCents: 0, color: "#FFFFFF" };
}

const rielFormatter = new Intl.NumberFormat("en-US");

/** "1,000៛" — whole riel, never shows a sign; caller prepends "+"/"−". */
export function formatCents(cents: number): string {
  return `${rielFormatter.format(Math.abs(cents) / 100)}${CURRENCY_SYMBOL}`;
}

/** Signed display: "+1,000៛" for positive, "−250៛" for negative,
 *  "0៛" for zero (no sign, no negative-zero). */
export function formatSignedCents(cents: number): string {
  if (cents > 0) return `+${formatCents(cents)}`;
  if (cents < 0) return `−${formatCents(cents)}`;
  return formatCents(cents);
}

/** Plain-text Khmer report for the clipboard. */
export function buildCheckingReport(inputs: CheckingInputs, finalBalanceCents: number): string {
  const winLostCents = signedWinLostCents(inputs.winLostAmount, inputs.winLostType);
  const extraCents = parseToCents(inputs.extraMoney) ?? 0;
  const newCents = parseToCents(inputs.newBalance) ?? 0;
  const result = getCheckingResult(finalBalanceCents);

  const oldCents = parseToCents(inputs.oldBalance) ?? 0;

  // Plain amounts (no leading "+") for the two balance lines.
  const plain = (cents: number) => (cents > 0 ? formatCents(cents) : formatSignedCents(cents));

  const lines: string[] = [
    "របាយការណ៍ផ្ទៀងផ្ទាត់",
    "────────────────────",
    `លុយចាស់: ${plain(oldCents)}`,
    `${inputs.winLostType === "win" ? "ឈ្នះ" : "ចាញ់"}: ${formatSignedCents(winLostCents)}`,
    `លុយថែម: ${formatSignedCents(extraCents)}`,
    `លុយសល់ជាក់ស្តែង: ${plain(newCents)}`,
    "────────────────────",
    `សមតុល្យចុងក្រោយ: ${formatSignedCents(finalBalanceCents)}`,
    "",
    `${result.label}: ${formatCents(result.amountCents)}`,
  ];
  return lines.join("\n");
}
