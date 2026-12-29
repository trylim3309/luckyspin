// SB24 API Configurations — internal API (spec: admin-authenticated, role
// permissioned, audited). One endpoint per operation set, following the
// existing /api/admin/* conventions.

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { SB24UrlError } from "@/lib/sb24/url-validation";
import { SB24_TEAMS } from "@/lib/sb24/teams";
import {
  canAccessAllTeams,
  canAccessTeam,
  requireSb24Admin,
} from "@/lib/sb24/session";
import {
  listAllTeamsWithStatus,
  getStatusSummary,
  saveConfig,
  SaveConfigInput,
} from "@/lib/sb24/config-service";

/** Resolve the live AdminUser row (cookie can predate permission edits). */
function lookupAdmin(id: string) {
  return prisma.adminUser.findUnique({
    where: { id },
    select: { role: true, permissions: true, teams: true, isActive: true },
  });
}

/** GET: every existing team + its configuration (passwords never returned). */
export async function GET(req: NextRequest) {
  // Read access for ALL SB24 menus — the Daily Reports and Cash Back pages
  // load their team list from this endpoint too (only PUT is restricted).
  const guard = await requireSb24Admin(req, {
    lookupAdmin,
    anyPermission: ["sb24_api_configurations", "sb24_daily_reports", "sb24_cash_back"],
  });
  if (guard.error) return guard.error;
  const { session } = guard;

  try {
    const all = await listAllTeamsWithStatus();
    const visible = all.filter(
      (t) => canAccessAllTeams(session) || canAccessTeam(session, t.team)
    );
    const summary = await getStatusSummary();
    return NextResponse.json({ teams: visible, summary });
  } catch (error) {
    console.error("SB24 config GET error:", error);
    return NextResponse.json({ error: "Failed to load SB24 configurations" }, { status: 500 });
  }
}

const URL_FIELDS = ["serverUrl", "apiBaseUrl", "authEndpoint", "reportEndpoint"] as const;

/** PUT: create/update a team's SB24 configuration. */
export async function PUT(req: NextRequest) {
  const guard = await requireSb24Admin(req, { lookupAdmin, permission: "sb24_api_configurations", roleIn: ["ADMIN", "SUPER_ADMIN"] });
  if (guard.error) return guard.error;
  const { session } = guard;

  try {
    const body = await req.json();
    const team = body?.team;
    if (!team || !SB24_TEAMS.includes(team)) {
      return NextResponse.json({ error: "A valid existing team is required" }, { status: 400 });
    }
    if (!canAccessTeam(session, team)) {
      return NextResponse.json({ error: "This team is not assigned to your admin account" }, { status: 403 });
    }

    // Editing credentials requires more than read access: writers must be
    // SUPER_ADMIN or hold the sb24 permission explicitly (read-only viewers
    // without it never reach this route; keep the explicit check anyway).
    if (session.role !== "SUPER_ADMIN" && !session.permissions.includes("sb24") && !session.permissions.includes("sb24_api_configurations")) {
      return NextResponse.json({ error: "You do not have permission to edit SB24 configurations" }, { status: 403 });
    }

    const input: SaveConfigInput = {
      team,
      updatedBy: session.name || session.id,
    };
    // Empty string means CLEAR: the dialog always sends every field, and an
    // admin blanking an optional field must no longer see the old value
    // reappear after a reload. undefined (field absent) still means "keep".
    for (const field of URL_FIELDS) {
      if (body[field] !== undefined) input[field] = (body[field] ?? "").toString().trim();
    }
    if (input.serverUrl === "") {
      return NextResponse.json({ error: "Server URL is required" }, { status: 400 });
    }
    if (body.authMethod !== undefined) input.authMethod = body.authMethod.toString().trim() || "FORM";
    if (body.timeoutMs !== undefined) input.timeoutMs = Number(body.timeoutMs);
    if (body.masterUsername !== undefined) input.masterUsername = body.masterUsername.toString().trim();
    // masterPassword: string sets/rotates, "" or null clears, undefined keeps
    if (body.masterPassword !== undefined) {
      input.masterPassword =
        body.masterPassword === null || body.masterPassword === ""
          ? null
          : body.masterPassword.toString();
    }
    // The dialog's "Integration enabled" switch — must actually be applied.
    if (body.integrationEnabled !== undefined) {
      input.integrationEnabled = body.integrationEnabled === true || body.integrationEnabled === "true";
    }

    const cfg = await saveConfig(input);
    return NextResponse.json({ config: cfg });
  } catch (error: unknown) {
    // instanceof (never a name check): URL errors mean "the admin typed
    // something wrong" — answer 400 with the actual reason, not a generic 500.
    if (error instanceof SB24UrlError || (error instanceof Error && error.name === "SB24UrlError")) {
      return NextResponse.json({ error: `${error.message} (URL security check)` }, { status: 400 });
    }
    if (error instanceof Error && error.message.startsWith("SB24_CREDENTIAL_KEY")) {
      return NextResponse.json({ error: error.message }, { status: 503 });
    }
    console.error("SB24 config PUT error:", error);
    return NextResponse.json({ error: "Failed to save the SB24 configuration" }, { status: 500 });
  }
}
