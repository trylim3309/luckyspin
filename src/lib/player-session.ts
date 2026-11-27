import type { NextResponse } from "next/server";

/**
 * Per-team player sessions with SERVER-SIDE invalidation:
 * every team's game is effectively its own site with its own session
 * cookies, so one browser can hold several team accounts at once.
 *
 * Session tokens carry an EPOCH suffix ("uuid:epoch"). Each login bumps the
 * user's sessionEpoch, and admin "logout user" bumps it too — a cookie whose
 * epoch no longer matches the DB is dead on the player's next request.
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

/** "<uuid>:<epoch>" → epoch (null = a pre-epoch session cookie). */
export function parseSessionTokenEpoch(value: string | undefined | null): number | null {
  if (!value) return null;
  const sep = value.lastIndexOf(":");
  if (sep === -1) return null; // pre-epoch cookie
  const epoch = Number(value.slice(sep + 1));
  return Number.isNaN(epoch) ? null : epoch;
}

/** A cookie epoch matches when equal; pre-epoch cookies only match epoch 0. */
export function verifyEpoch(tokenEpoch: number | null, userEpoch: number | null): boolean {
  const expected = userEpoch ?? 0;
  return tokenEpoch === null ? expected === 0 : tokenEpoch === expected;
}

interface CookieSource {
  get: (name: string) => { value: string } | undefined;
}

/** Read the player id + token epoch for ONE team (team cookie, legacy fallback). */
export function readPlayerSession(
  source: CookieSource,
  team: string | null | undefined,
): { userId: string; tokenEpoch: number | null; teamFromCookie: string | null } | null {
  const scopes: Array<[string, string, string]> = [];
  if (team) scopes.push([playerIdCookie(team), sessionTokenCookie(team), team]);
  scopes.push([LEGACY_ID, LEGACY_TOKEN, ""]);
  for (const [idName, tokName, teamFromCookie] of scopes) {
    const id = source.get(idName)?.value;
    if (id) {
      return {
        userId: id,
        tokenEpoch: parseSessionTokenEpoch(source.get(tokName)?.value),
        teamFromCookie: teamFromCookie || null,
      };
    }
  }
  return null;
}

/** Read the player id for ONE team (team cookie first, legacy fallback). */
export function readPlayerIdForTeam(
  source: CookieSource,
  team: string | null | undefined,
): string | null {
  return readPlayerSession(source, team)?.userId ?? null;
}

/** First player session found across every team scope (+ legacy). */
export function readAnyPlayerId(source: CookieSource): string | null {
  return readPlayerSession(source, null)?.userId ?? null;
}

/** All distinct player ids currently signed in (one per team scope). */
export function readAllPlayerIds(
  source: CookieSource,
): Array<{ userId: string; tokenEpoch: number | null }> {
  const out: Array<{ userId: string; tokenEpoch: number | null }> = [];
  for (const team of PLAYER_TEAMS) {
    const id = source.get(playerIdCookie(team))?.value;
    if (id) {
      const tokenEpoch = parseSessionTokenEpoch(source.get(sessionTokenCookie(team))?.value);
      if (!out.some((x) => x.userId === id)) out.push({ userId: id, tokenEpoch });
    }
  }
  const legacyId = source.get(LEGACY_ID)?.value;
  if (legacyId && !out.some((x) => x.userId === legacyId)) {
    out.push({ userId: legacyId, tokenEpoch: parseSessionTokenEpoch(source.get(LEGACY_TOKEN)?.value) });
  }
  return out;
}

/**
 * Write this team's session (token carries the epoch) without touching other
 * teams' sessions — plus the legacy pair so older readers keep working.
 */
export function setPlayerSessionCookies(
  response: NextResponse,
  team: string,
  userId: string,
  token: string,
  epoch: number,
): void {
  const scopedToken = `${token}:${epoch}`;
  response.cookies.set(sessionTokenCookie(team), scopedToken, { ...COOKIE_OPTS });
  response.cookies.set(playerIdCookie(team), userId, { ...COOKIE_OPTS });
  response.cookies.set(LEGACY_TOKEN, scopedToken, { ...COOKIE_OPTS });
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

const CLEAR_OPTS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  maxAge: 0,
  path: "/",
};

/** Log out of ONE team's session only: other teams' games in the same
 *  browser keep the player signed in. The legacy pair is ALWAYS cleared —
 *  it is a "last login wins" scratch pair, so leaving it after a scoped
 *  logout would resurrect a stale session for the logged-out team. */
export function clearTeamSessionCookies(
  response: NextResponse,
): void {
  response.cookies.set(LEGACY_ID, "", CLEAR_OPTS);
  response.cookies.set(LEGACY_TOKEN, "", CLEAR_OPTS);
}
