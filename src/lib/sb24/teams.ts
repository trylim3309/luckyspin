// SB24 teams list derived from the Teams Engine (prisma Team enum) — never a
// hardcoded list, so new teams added to the schema appear automatically.
import { Team } from "@prisma/client";

export const SB24_TEAMS = Object.values(Team) as string[];

/**
 * Bank IN per team (user rule 2026-12-28): KING88 collects via ABA;
 * SKY24 and B88 collect via ACLEDA. Drives the report's Bank IN column
 * and its Excel/print export.
 */
export const TEAM_BANK_IN: Record<string, string> = {
  KING88: "ABA",
  SKY24: "ACLEDA",
  B88: "ACLEDA",
};
