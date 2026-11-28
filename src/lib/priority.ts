// Single source of truth for old-customer priority — the ONLY priority rule
// in the codebase. 2-value system:
//   played < 15 days ago -> FREQUENT
//   >= 15 days / no valid date -> LAPSED (a date that can't be confirmed as
//   recent counts as needing follow-up)
export function computePriority(lastPlayDate: unknown): "FREQUENT" | "LAPSED" {
  if (!lastPlayDate) return "LAPSED";
  const d = new Date(lastPlayDate as string | Date);
  if (Number.isNaN(d.getTime())) return "LAPSED";
  const daysSince = Math.floor((Date.now() - d.getTime()) / (1000 * 60 * 60 * 24));
  return daysSince < 15 ? "FREQUENT" : "LAPSED";
}

// Old-customer result from the stop-gap rule (user 2026-11-28): the "stopped
// play" duration is the days between the PREVIOUS last play and this one.
//   gap < 3 days  -> លេងធម្មតា (REGULAR_PLAYER)  — they never really stopped
//   gap >= 3 days -> លេងវិញ (RETURNED_PLAYER)    — stopped and came back
// Accounts with no previous date on record are old customers coming back,
// so callers treat them as RETURNED_PLAYER (see the upload and edit routes).
export function resultForPlayDate(newDate: Date, previousDate: Date): "REGULAR_PLAYER" | "RETURNED_PLAYER" {
  const gapDays = Math.floor((newDate.getTime() - previousDate.getTime()) / (1000 * 60 * 60 * 24));
  return gapDays < 3 ? "REGULAR_PLAYER" : "RETURNED_PLAYER";
}
