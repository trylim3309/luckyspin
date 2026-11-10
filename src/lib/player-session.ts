import type { NextResponse } from "next/server";

/**
 * Per-team player sessions: every team's game is effectively its own site
 * with its own session cookies, so one browser can hold several team
 * accounts at once (e.g. agents testing all three games, or a player
 * belonging to several teams' outreach lists).
 *
 * Names: spin_user_id_<team> / spin_session_token_<team> (lowercase team).
 * The original spin_user_id / spin_session_tokens remain as LEGACY fallbacks:
 * they are still read for anyone logged in before this change, and written
 * on login so older readers keep working (last login wins for legacy reads).
 */

export const PLAYER_TEAMS = ["KING88", "SKY24", "B88"] as const;
export type PlayerTeam = (typeof PLAYER_TEAMS)[number];

const LEGACY_ID = "spin_user_id";
const LEGACY_TOKEN = "spin_session_token";

const COOKIE_OPTS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  maxAge: 7 * 24 * 60 * 60, // 7 days
  path: "/",
};

export const playerIdCookie = (team: string) => `spin_user_id_${team.toLowerCase()}`;
export const sessionTokenCookie = (team: string) => `spin_session_token_${team.toLowerCase()}`;

/** Read the player id for ONE team (team cookie first, legacy fallback). */
export function readPlayerIdForTeam(
  source: { get: (name: string) => { value: string } | undefined },
  team: string | null | undefined,
): string | null {
  if (team) {
    const scoped = source.get(playerIdCookie(team))?.value;
    if (scoped) return scoped;
  }
  return source.get(LEGACY_ID)?.value ?? null;
}

/** First player session found across every team scope (+ legacy). */
export function readAnyPlayerId(
  source: { get: (name: string) => { value: string } | undefined },
): string | null {
  for (const team of PLAYER_TEAMS) {
    const scoped = source.get(playerIdCookie(team))?.value;
    if (scoped) return scoped;
  }
  return source.get(LEGACY_ID)?.value ?? null;
}

/** All distinct player ids currently signed in (one per team scope). */
export function readAllPlayerIds(
  source: { get: (name: string) => { value: string } | undefined },
): string[] {
  const ids: string[] = [];
  for (const team of PLAYER_TEAMS) {
    const id = source.get(playerIdCookie(team))?.value;
    if (id && !ids.includes(id)) ids.push(id);
  }
  const legacy = source.get(LEGACY_ID)?.value;
  if (legacy && !ids.includes(legacy)) ids.push(legacy);
  return ids;
}

/**
 * Write this team's session without touching other teams' sessions —
 * plus the legacy pair so older readers keep working.
 */
export function setPlayerSessionCookies(
  response: NextResponse,
  team: string,
  userId: string,
  token: string,
): void {
  response.cookies.set(sessionTokenCookie(team), token, COOKIE_OPTS);
  response.cookies.set(playerIdCookie(team), userId, { ...COOKIE_OPTS });
  response.cookies.set(LEGACY_TOKEN, token, { ...COOKIE_OPTS });
  response.cookies.set(LEGACY_ID, userId, { ...COOKIE_OPTS });
}

/** Log out of everything (team scopes + legacy). */
export function clearPlayerSessionCookies(response: NextResponse): void {
  const names = [
    ...PLAYER_TEAMS.flatMap((t) => [playerIdCookie(t), sessionTokenCookie(t)]),
    LEGACY_ID,
    LEGACY_TOKEN,
  ];
  for (const name of names) {
    response.cookies.set(name, "", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", maxAge: 0, path: "/" });
  }
}
