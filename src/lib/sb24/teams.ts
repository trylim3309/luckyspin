// SB24 teams list derived from the Teams Engine (prisma Team enum) — never a
// hardcoded list, so new teams added to the schema appear automatically.
import { Team } from "@prisma/client";

export const SB24_TEAMS = Object.values(Team) as string[];
