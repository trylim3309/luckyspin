// SB24 External Session Manager — isolated external reporting sessions.
//
// Isolation axes (spec section "Session Isolation"): local admin user,
// team, external agent identity, provider connection. Every session row also
// pins the configVersion it was created under — a configuration change bumps
// that version, which instantly makes older sessions stale.
//
// The row id is an opaque random reference handed to the frontend. Provider
// session state (cookies/tokens) is stored ENCRYPTED server-side
// (providerState) and never leaves the server.

import { prisma } from "@/lib/prisma";
import { ExternalVerificationRequiredError } from "@/lib/sb24/client";
import { encryptSecret, SB24KeyMismatchError } from "@/lib/sb24/crypto";
import { logConnection } from "@/lib/sb24/config-service";
import { startWsKeeper, stopWsKeeper } from "@/lib/sb24/ws-keeper";

const AGENT_SESSION_TTL_MS = 8 * 60 * 60 * 1000; // 8h bound on external reporting sessions

export interface AgentSessionInfo {
  id: string;
  team: string;
  agentUsername: string;
  createdAt: Date;
  expiresAt: Date;
}

export type AgentSessionErrorCode =
  | "MISSING_CONFIG"
  | "DISABLED"
  | "FORBIDDEN_TEAM"
  | "AUTH_FAILED"
  | "EXPIRED"
  | "NOT_FOUND"
  | "PENDING_VERIFICATION"
  | "IN_PROGRESS"
  | "INVALID_DATE";

export class AgentSessionError extends Error {
  constructor(message: string, public readonly code: AgentSessionErrorCode = "AUTH_FAILED") {
    super(message);
  }
}

/** Housekeeping: mark dead sessions lazily on every access. */
async function reapExpirations() {
  try {
    await prisma.sB24AgentSession.updateMany({
      where: { status: "ACTIVE", expiresAt: { lt: new Date() } },
      data: { status: "EXPIRED", revokedReason: "EXPIRED" },
    });
  } catch {
    // non-fatal
  }
}

/**
 * Open a new isolated agent session for (admin user, team, agent).
 * Flow order enforced here: team access → enabled config → master connection
 * (when verified) → agent authentication (when verified) → session row.
 */
export async function openAgentSession(input: {
  adminUserId: string;
  adminName: string;
  adminTeams: string[];
  team: string;
  agentUsername: string;
  // Agent passwords are deliberately never returned or persisted — they are
  // consumed by this call and dropped.
  agentPassword: string;
}): Promise<AgentSessionInfo> {
  const { adminUserId, adminName, adminTeams, team, agentUsername, agentPassword } = input;

  if (!agentUsername || !agentPassword) {
    throw new AgentSessionError("External agent username and password are required", "AUTH_FAILED");
  }

  // 1. team authorization: the admin session must know this team
  if (!adminTeams.includes(team)) {
    throw new AgentSessionError("This team is not assigned to your admin account", "FORBIDDEN_TEAM");
  }

  // 2. live config must exist and be enabled
  const cfg = await prisma.sB24Config.findUnique({ where: { team: team as never } });
  if (!cfg || !cfg.serverUrl) {
    throw new AgentSessionError("This team has no SB24 API configuration yet", "MISSING_CONFIG");
  }
  if (!cfg.integrationEnabled) {
    throw new AgentSessionError("SB24 integration is disabled for this team", "DISABLED");
  }

  // 3. close any previous active session for this (admin, team) — exactly one
  //    reporting context per user/team pair, so every switch isolates
  // Close any previous keeper socket (single live provider session per admin+team)
  const previous = await prisma.sB24AgentSession.findMany({
    where: { adminUserId, team: team as never, status: "ACTIVE" },
    select: { id: true },
  });
  for (const prev of previous) stopWsKeeper(prev.id);
  await prisma.sB24AgentSession.updateMany({
    where: { adminUserId, team: team as never, status: "ACTIVE" },
    data: { status: "REVOKED", revokedAt: new Date(), revokedReason: "SWITCH_AGENT" },
  });

  const client = await import("@/lib/sb24/client");

  try {
    // Master connection when the provider's mechanism is verified: with
    // stored master credentials an authenticated master session is required
    // first; without credentials this resolves to null. Until the provider
    // verifies endpoints, authenticateMaster/authenticateAgent raise
    // ExternalVerificationRequiredError and nothing below runs.
    const masterState = await loadMasterState({
      ...cfg,
      configId: cfg.id,
      team,
      serverUrl: cfg.serverUrl as string,
      adminId: adminUserId,
      adminName,
    });

    const agentState = await client.authenticateAgent(
      { serverUrl: cfg.serverUrl, authEndpoint: cfg.authEndpoint, timeoutMs: cfg.timeoutMs },
      { masterState, agentUsername, agentPassword }
    );

    const created = await prisma.sB24AgentSession.create({
      data: {
        adminUserId,
        adminName,
        team: team as never,
        agentUsername,
        providerState: encryptSecret(agentState.providerState),
        configVersion: cfg.configVersion,
        expiresAt: new Date(
          Math.min(Date.now() + AGENT_SESSION_TTL_MS, agentState.expiresAt.getTime() || Date.now() + AGENT_SESSION_TTL_MS)
        ),
      },
      select: { id: true, team: true, agentUsername: true, createdAt: true, expiresAt: true },
    });

    // Hold the provider's socket.io connection for the whole session — the
    // BFF session is tied to it; without the live socket the provider expires
    // the session within seconds (observed 2026-12-29).
    const cookieHeader = (() => {
      try {
        return (JSON.parse(agentState.providerState) as { cookieHeader?: string }).cookieHeader ?? "";
      } catch {
        return "";
      }
    })();
    startWsKeeper({
      sessionId: created.id,
      serverUrl: cfg.serverUrl as string,
      cookieHeader,
      onForceLogout: async (reason) => {
        await prisma.sB24AgentSession.updateMany({
          where: { id: created.id, status: "ACTIVE" },
          data: { status: "EXPIRED", revokedAt: new Date(), revokedReason: "PROVIDER_LOGOUT", providerState: null },
        }).catch(() => undefined);
        await logConnection({
          configId: cfg.id,
          team,
          adminId: adminUserId,
          adminName,
          action: "AGENT_LOGIN",
          status: "SESSION_EXPIRED",
          message: `Provider ended the session (${reason}) — please sign in again`,
        }).catch(() => undefined);
      },
    });

    await logConnection({
      configId: cfg.id,
      team,
      adminId: adminUserId,
      adminName,
      action: "AGENT_LOGIN",
      status: "OK",
      message: `Agent session opened for ${agentUsername}`,
    });

    return created;
  } catch (e: unknown) {
    if (e instanceof ExternalVerificationRequiredError) {
      throw new AgentSessionError(e.message, "PENDING_VERIFICATION");
    }
    const message = e instanceof Error ? e.message : "Agent authentication failed";
    await logConnection({
      configId: cfg.id,
      team,
      adminId: adminUserId,
      adminName,
      action: "AGENT_LOGIN",
      status: "FAIL",
      message: message.slice(0, 300), // no credentials ever reach the log
    });
    throw e instanceof AgentSessionError ? e : new AgentSessionError(message, "AUTH_FAILED");
  }
}

/**
 * Master connection step of the authentication flow. When the provider's
 * verified mechanism exists, this establishes/renews the team's master
 * session and returns its (opaque) state for the agent login to bind to.
 * Until verified endpoints arrive there is nothing official to call, so it
 * returns null — agent authentication then carries the
 * ExternalVerificationRequiredError and the flow fails closed.
 */
async function loadMasterState(cfg: {
  configId: string | undefined;
  team: string;
  serverUrl: string;
  authEndpoint: string | null;
  authMethod: string;
  timeoutMs: number;
  masterUsername: string | null;
  masterPasswordEnc: string | null;
  adminId?: string | null;
  adminName?: string | null;
}): Promise<string | null> {
  if (!cfg.masterUsername || !cfg.masterPasswordEnc) return null;
  const client = await import("@/lib/sb24/client");
  try {
    const result = await client.authenticateMaster(cfg);
    return result.providerState;
  } catch (e: unknown) {
    if (e instanceof SB24KeyMismatchError || (e instanceof Error && e.name === "SB24KeyMismatchError")) {
      // The stored master password was encrypted in a different environment
      // (key mismatch — typically a database synced from production while
      // this environment's SB24_CREDENTIAL_KEY differs). The master linkage
      // is optional: agent login and reports still work (the provider scopes
      // every report server-side). Proceed without it, but say so in the log.
      await logConnection({
        configId: cfg.configId ?? "unknown",
        team: cfg.team,
        adminId: cfg.adminId ?? null,
        adminName: cfg.adminName ?? null,
        action: "AGENT_LOGIN",
        status: "OK",
        message: "Stored master credentials unreadable in this environment (key mismatch) — continuing without master linkage",
      });
      return null;
    }
    if (e instanceof Error && e.name === "SB24AuthError") {
      throw new (await import("@/lib/sb24/client")).SB24AuthError(
        "Invalid external master credentials"
      );
    }
    throw e;
  }
}

/**
 * Validate + return the active session for this admin user, enforcing the
 * config-version pin (stale after any configuration change).
 */
export async function getActiveSession(adminUserId: string): Promise<AgentSessionInfo> {
  await reapExpirations();
  const s = await prisma.sB24AgentSession.findFirst({
    where: { adminUserId, status: "ACTIVE" },
    orderBy: { lastUsedAt: "desc" },
    select: { id: true, team: true, agentUsername: true, createdAt: true, expiresAt: true, configVersion: true },
  });
  if (!s) {
    throw new AgentSessionError("No active external agent session", "NOT_FOUND");
  }
  const cfg = await prisma.sB24Config.findUnique({
    where: { team: s.team as never },
    select: { configVersion: true, integrationEnabled: true },
  });
  if (!cfg || !cfg.integrationEnabled || cfg.configVersion > s.configVersion) {
    if (cfg) {
      await prisma.sB24AgentSession.update({
        where: { id: s.id },
        data: { status: "EXPIRED", revokedReason: "CONFIG_CHANGE" },
      });
    }
    throw new AgentSessionError(
      "The team's SB24 configuration changed — please authenticate again",
      "EXPIRED"
    );
  }
  const info: AgentSessionInfo = { id: s.id, team: s.team, agentUsername: s.agentUsername, createdAt: s.createdAt, expiresAt: s.expiresAt };
  return info;
}

/** Mark active sessions revoked (reason-tracked), optionally wiping state. */
export async function revokeSession(
  adminUserId: string,
  reason: "SWITCH_AGENT" | "SWITCH_TEAM" | "DISCONNECT" | "ADMIN_LOGOUT" | "CONFIG_CHANGE" | "EXPIRED",
  wipeState = false
) {
  const active = await prisma.sB24AgentSession.findMany({
    where: { adminUserId, status: "ACTIVE" },
    select: { id: true },
  });
  for (const a of active) stopWsKeeper(a.id);
  await prisma.sB24AgentSession.updateMany({
    where: { adminUserId, status: "ACTIVE" },
    data: {
      status: "REVOKED",
      revokedAt: new Date(),
      revokedReason: reason,
      ...(wipeState ? { providerState: null } : {}),
    },
  });
}

/** Disconnect: revoke + clear provider state (cookies/tokens) immediately. */
export async function disconnectSession(adminUserId: string): Promise<void> {
  await reapExpirations();
  const active = await prisma.sB24AgentSession.findMany({
    where: { adminUserId, status: "ACTIVE" },
    select: { id: true, team: true },
  });
  await revokeSession(adminUserId, "DISCONNECT", true);
  for (const s of active) {
    const cfg = await prisma.sB24Config.findUnique({ where: { team: s.team as never } });
    if (cfg) {
      await logConnection({
        configId: cfg.id,
        team: s.team,
        adminId: adminUserId,
        action: "DISCONNECT",
        status: "OK",
        message: "Agent session disconnected; provider state cleared",
      });
    }
  }
}

/** Called when an admin logs out of the existing admin web. */
export async function revokeAllForAdmin(adminUserId: string) {
  await revokeSession(adminUserId, "ADMIN_LOGOUT", true);
}

/**
 * Deduplication: an identical pending authentication is not re-issued while
 * one is running (prevents overlapping auth + accidental double logins).
 * Callers surface a friendly "already in progress" message.
 */
const pendingAuths = new Set<string>();
export function withAuthDedup<T>(key: string, fn: () => Promise<T>): Promise<T> {
  if (pendingAuths.has(key)) {
    throw new AgentSessionError("An authentication attempt is already running", "IN_PROGRESS");
  }
  pendingAuths.add(key);
  return fn().finally(() => {
    pendingAuths.delete(key);
  });
}
