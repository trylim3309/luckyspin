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
