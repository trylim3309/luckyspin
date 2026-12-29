// Admin session + SB24 permission helpers for the SB24 API routes, following
// the existing admin_session cookie convention (src/app/api/admin-login).
// Zero changes to the existing admin auth system — just reads it.

import { NextRequest, NextResponse } from "next/server";
import { Team } from "@prisma/client";

export interface AdminSession {
  id: string;
  name: string;
  role: string;
  permissions: string[];
  teams: string[];
}

/** Permission key that grants access to all SB24 pages/APIs. */
export const SB24_PERMISSION = "sb24";

/** Per-menu SB24 permission keys (assignable in the Roles page). */
export const SB24_PERMISSION_KEYS = {
  apiConfigurations: "sb24_api_configurations",
  dailyReports: "sb24_daily_reports",
  cashBack: "sb24_cash_back",
} as const;

export function getAdminSession(req: NextRequest): AdminSession | null {
  const cookie = req.cookies.get("admin_session");
  if (!cookie) return null;
  try {
    const parsed = JSON.parse(
      Buffer.from(cookie.value, "base64").toString()
    ) as AdminSession & { type?: string };
    if (parsed.type !== "admin") return null;
    return {
      id: parsed.id,
      name: parsed.name,
      role: parsed.role,
      permissions: parsed.permissions || [],
      teams: parsed.teams || [],
    };
  } catch {
    return null;
  }
}

/**
 * Authorize an API request for SB24 use. SUPER_ADMIN, a cookie without
 * permissions (legacy full access), a live "sb24" permission pass (all pages),
 * or one of the per-menu keys (opts.permission / opts.anyPermission).
 * DB row values stay authoritative for permission/role edits made after the
 * cookie was minted (the /api/admin/me pattern), so we re-check lazily
 * through the passed lookup.
 */
export async function requireSb24Admin(
  req: NextRequest,
  opts: {
    lookupAdmin?: (id: string) => Promise<{ role: string; permissions: string[]; teams?: string[]; isActive?: boolean } | null>;
    /** Specific per-menu key required (the parent "sb24" key also grants it). */
    permission?: string;
    /** Any one of these keys grants access. */
    anyPermission?: string[];
    /** Role restriction: when set, the admin's role must be one of these. */
    roleIn?: string[];
  } = {}
): Promise<{ session: AdminSession; error?: never } | { session?: never; error: NextResponse }> {
  const requiredKeys = [opts.permission, ...(opts.anyPermission ?? [])].filter(Boolean) as string[];
  let keys = requiredKeys;
  if (!keys.includes(SB24_PERMISSION)) keys = [SB24_PERMISSION, ...keys];

  const session = getAdminSession(req);
  if (!session) {
    return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }

  if (opts.lookupAdmin) {
    try {
      const live = await opts.lookupAdmin(session.id);
      if (live) {
        if (live.isActive === false) {
          return {
            error: NextResponse.json(
              { error: "Admin account is inactive" },
              { status: 403 }
            ),
          };
        }
        session.role = live.role;
        session.permissions = live.permissions || [];
        session.teams = live.teams || [];
      }
    } catch {
      // fall back to cookie values
    }
  }

  const permitted =
    session.role === "SUPER_ADMIN" ||
    session.permissions.length === 0 ||
    keys.some((p) => session.permissions.includes(p));
  if (!permitted) {
    return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }

  if (opts.roleIn && !opts.roleIn.includes(session.role) && session.role !== "SUPER_ADMIN") {
    return {
      error: NextResponse.json(
        { error: "API Configurations is restricted to Admin accounts" },
        { status: 403 }
      ),
    };
  }

  return { session };
}

/** Team-level check: admins may only touch teams they belong to. */
export function canAccessTeam(session: AdminSession, team: string): boolean {
  if (session.role === "SUPER_ADMIN") return true;
  return session.teams.includes(team as Team);
}

export function canAccessAllTeams(session: AdminSession): boolean {
  return session.role === "SUPER_ADMIN";
}
