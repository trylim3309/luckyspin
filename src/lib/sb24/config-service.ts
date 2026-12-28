// SB24 Configuration Service — one connection per existing Team. Builds on
// the existing Teams Engine (the `Team` enum), never duplicating team
// management. All credential material is written encrypted and never returned
// by reads (UI gets masked values only).

import { prisma } from "@/lib/prisma";
import { Prisma, Team } from "@prisma/client";
import {
  CONNECTION_STATUS,
  isApprovedPartnerHost,
  probeServer,
  toTarget,
} from "@/lib/sb24/client";
import { SB24UrlError, validateExternalUrl } from "@/lib/sb24/url-validation";
import { encryptSecret } from "@/lib/sb24/crypto";

/** All existing teams, straight from the Teams Engine (schema enum). */
export async function listAllTeams(): Promise<string[]> {
  return Object.values(Team) as string[];
}

const PUBLIC_CONFIG_FIELDS = {
  id: true,
  team: true,
  provider: true,
  serverUrl: true,
  apiBaseUrl: true,
  authEndpoint: true,
  reportEndpoint: true,
  authMethod: true,
  timeoutMs: true,
  masterUsername: true,
  integrationEnabled: true,
  connectionStatus: true,
  statusMessage: true,
  lastConnectionAttempt: true,
  lastSuccessfulConnect: true,
  lastAuthFailure: true,
  lastConfigUpdate: true,
  lastConnectionError: true,
  responseTimeMs: true,
  configVersion: true,
  // NEVER: masterPasswordEnc (write-only)
} as const;

export type PublicSB24Config = Omit<Prisma.SB24ConfigGetPayload<{ select: typeof PUBLIC_CONFIG_FIELDS }>, "masterPasswordEnc"> & { masterPasswordEnc?: string };
export async function getConfigForTeam(team: string) {
  return prisma.sB24Config.findUnique({ where: { team: team as never } });
}
export async function listConfigs() {
  return prisma.sB24Config.findMany({ select: PUBLIC_CONFIG_FIELDS });
}
/** Every existing team paired with its config row (null when unconfigured). */
export async function listAllTeamsWithStatus() {
  const teams = await listAllTeams();
  const configs = await prisma.sB24Config.findMany({ select: PUBLIC_CONFIG_FIELDS });
  const byTeam = new Map(configs.map((c) => [c.team as string, c]));
  return teams.map((team) => ({ team, config: byTeam.get(team) ?? null }));
}

// ---------------------------------------------------------------------------
// Audit log (append-only; safe messages only)
// ---------------------------------------------------------------------------

export async function logConnection(input: {
  configId: string;
  team: string;
  adminId?: string | null;
  adminName?: string | null;
  action:
    | "TEST"
    | "SAVE"
    | "ENABLE"
    | "DISABLE"
    | "MASTER_LOGIN"
    | "AGENT_LOGIN"
    | "REPORT"
    | "DISCONNECT"
    | "LOGOUT";
  status: string;
  message?: string | null;
  durationMs?: number | null;
}) {
  try {
    await prisma.sB24ConnectionLog.create({
      data: {
        configId: input.configId,
        team: input.team as never,
        adminId: input.adminId ?? null,
        adminName: input.adminName ?? null,
        action: input.action,
        status: input.status,
        message: input.message ?? null,
        durationMs: input.durationMs ?? null,
      },
    });
  } catch (e) {
    // audit must never break the operation; surface only internally
    console.error("SB24 log write failed:", e);
  }
}

/** Trim the log trail so a per-team view stays bounded. */
export async function getTeamLogs(team: string, limit = 50) {
  return prisma.sB24ConnectionLog.findMany({
    where: { team: team as never },
    orderBy: { createdAt: "desc" },
    take: Math.min(limit, 200),
    select: {
      id: true, action: true, status: true, message: true,
      adminName: true, durationMs: true, createdAt: true,
    },
  });
}

// ---------------------------------------------------------------------------
// Save / update configuration
// ---------------------------------------------------------------------------

export interface SaveConfigInput {
  team: string;
  serverUrl?: string;
  apiBaseUrl?: string;
  authEndpoint?: string;
  reportEndpoint?: string;
  authMethod?: string;
  timeoutMs?: number;
  masterUsername?: string;
  /** null clears the stored password; undefined keeps the existing one */
  masterPassword?: string | null;
  /** undefined keeps the existing toggle; a boolean applies it immediately */
  integrationEnabled?: boolean;
  updatedBy: string;
}

function validateSb24ConfigUrls(input: SaveConfigInput) {
  if (input.serverUrl) {
    validateExternalUrl(input.serverUrl);
    if (!isApprovedPartnerHost(input.serverUrl)) {
      throw new SB24UrlError("Server URL is not on the approved partner domain list", "BLOCKED_HOST");
    }
  }
  for (const key of ["apiBaseUrl", "authEndpoint", "reportEndpoint"] as const) {
    const v = input[key];
    if (!v || v.trim() === "") continue;
    if (key === "authEndpoint" || key === "reportEndpoint") {
      // These two hold endpoint targets: a path ("/bff/auth/login") relative to
      // the server URL, or a full HTTPS URL (e.g. a self-hosted API base).
      // Neither is fetched here, but normalize now so a bad value never lands
      // in storage silently.
      if (v.startsWith("/")) {
        if (/\s/.test(v.trim())) {
          throw new SB24UrlError("Endpoint path must not contain spaces", "INVALID_URL");
        }
      } else {
        validateExternalUrl(v);
      }
    } else {
      validateExternalUrl(v);
    }
  }
}

export async function saveConfig(input: SaveConfigInput): Promise<PublicSB24Config> {
  validateSb24ConfigUrls(input);

  const data: Record<string, unknown> = { updatedAt: new Date() };
  for (const key of ["serverUrl", "apiBaseUrl", "authEndpoint", "reportEndpoint", "authMethod", "masterUsername"] as const) {
    const v = input[key];
    if (v !== undefined) data[key] = v === "" ? null : v;
  }
  if (input.timeoutMs !== undefined) {
    const t = Number(input.timeoutMs);
    data.timeoutMs = Number.isFinite(t) && t >= 1000 && t <= 60000 ? Math.floor(t) : 20000;
  }
  if (input.masterPassword !== undefined) {
    if (input.masterPassword === null || input.masterPassword === "") {
      data.masterPasswordEnc = null;
    } else {
      data.masterPasswordEnc = encryptSecret(input.masterPassword);
    }
  }
  if (input.integrationEnabled !== undefined) {
    data.integrationEnabled = !!input.integrationEnabled;
  }

  // team is immutable — a config always keeps its team id (renames of the
  // team label don't touch this row; disable/deletion policies are enforced
  // at reporting time from the live Teams Engine).
  const updated = (await prisma.sB24Config.upsert({
    where: { team: input.team as never },
    update: {
      ...(data as object),
      lastConfigUpdate: new Date(),
      configVersion: { increment: 1 },
      updatedBy: input.updatedBy,
    },
    create: {
      team: input.team as never,
      ...(data as object),
      lastConfigUpdate: new Date(),
      updatedBy: input.updatedBy,
    },
    select: PUBLIC_CONFIG_FIELDS,
  })) as unknown as PublicSB24Config;

  // Any configuration change invalidates this team's external sessions and
  // drops the stored connection status until a new test/connect run — never
  // show an old "connected" signal after the target changed.
  await prisma.$transaction([
    prisma.sB24AgentSession.updateMany({
      where: { team: input.team as never, status: "ACTIVE" },
      data: { status: "REVOKED", revokedAt: new Date(), revokedReason: "CONFIG_CHANGE" },
    }),
    prisma.sB24Config.update({
      where: { team: input.team as never },
      data: {
        connectionStatus: updated.integrationEnabled ? CONNECTION_STATUS.CONFIG_ERROR : CONNECTION_STATUS.DISABLED,
        statusMessage: "Configuration changed — run a connection test",
      },
    }),
  ]);

  // Re-read AFTER the status transaction so callers (and the dialog) get the
  // real post-save status instead of the pre-transaction snapshot.
  const final = (await prisma.sB24Config.findUnique({
    where: { team: input.team as never },
    select: PUBLIC_CONFIG_FIELDS,
  })) as unknown as PublicSB24Config;

  await logConnection({
    configId: updated.id,
    team: input.team,
    adminId: input.updatedBy,
    adminName: input.updatedBy,
    action: "SAVE",
    status: "OK",
    message: `Configuration updated (version ${final.configVersion})${input.masterPassword !== undefined ? "; master credentials replaced" : ""}${input.integrationEnabled !== undefined ? `; integration ${input.integrationEnabled ? "enabled" : "disabled"}` : ""}`,
  });

  return final as never;
}

// ---------------------------------------------------------------------------
// Test connection — REAL reachability probe through the SSRF validator.
// An authenticated "Connected" status only lands via verified provider auth
// (client.ts); until then the honest result is: server reachable/unavailable.
// ---------------------------------------------------------------------------

export interface TestResult {
  reachable: boolean;
  status?: number;
  durationMs?: number;
  /** Auth outcome when reachable: CONNECTED | AUTH_FAILED | CONFIG_ERROR. */
  authState?: string;
  /** Human-readable result (auth outcome or reachability error). */
  message?: string;
  error?: string;
  nextAction: "READY_FOR_VERIFIED_AUTH" | "FIX_URL" | "CHECK_NETWORK";
}

export async function testConnection(team: string): Promise<TestResult> {
  const cfg = await getConfigForTeam(team);
  if (!cfg) {
    return { reachable: false, error: "No SB24 configuration for this team yet", nextAction: "FIX_URL" };
  }
  if (cfg.integrationEnabled === false) {
    // Configured but disabled: status is DISABLED until enabled.
    await prisma.sB24Config.update({
      where: { team: team as never },
      data: { connectionStatus: "DISABLED", statusMessage: "Integration disabled" },
    });
    return { reachable: false, error: "Integration is disabled for this team — enable it before testing", nextAction: "FIX_URL" };
  }
  if (!cfg.serverUrl) {
    return { reachable: false, error: "No server URL configured", nextAction: "FIX_URL" };
  }

  await prisma.sB24Config.update({
    where: { team: team as never },
    data: { connectionStatus: "TESTING", statusMessage: "Testing…", lastConnectionAttempt: new Date() },
  });

  const attempt = await probeServer(toTarget({ ...cfg, serverUrl: cfg.serverUrl as string }));

  if (!attempt.reachable) {
    const message = attempt.error || "Server unreachable";
    const result: TestResult = {
      reachable: false,
      error: attempt.error,
      nextAction: attempt.error === "Server unreachable" || attempt.error === "Request timed out" ? "CHECK_NETWORK" : "FIX_URL",
    };
    await prisma.sB24Config.update({
      where: { team: team as never },
      data: {
        connectionStatus: "SERVER_UNAVAILABLE",
        statusMessage: message,
        lastConnectionAttempt: new Date(),
        responseTimeMs: null,
        lastConnectionError: message,
      },
    });
    await logConnection({
      configId: cfg.id, team, action: "TEST", status: "FAIL",
      message, durationMs: null,
    });
    return result;
  }

  // Reachable: when master credentials are stored, verify them with a real
  // BFF login (the honest "Connected" only comes from an actual auth result).
  let message: string;
  let status: string;
  if (cfg.masterUsername && cfg.masterPasswordEnc) {
    try {
      const client = await import("@/lib/sb24/client");
      const master = await client.authenticateMaster({
        serverUrl: cfg.serverUrl,
        authEndpoint: cfg.authEndpoint,
        authMethod: cfg.authMethod,
        timeoutMs: cfg.timeoutMs,
        masterUsername: cfg.masterUsername,
        masterPasswordEnc: cfg.masterPasswordEnc,
      });
      const who = JSON.parse(master.providerState) as { user?: { username?: string; role?: string } };
      status = "CONNECTED";
      message = `Master authenticated as ${who.user?.username || cfg.masterUsername} (${who.user?.role || "?"}) — ${attempt.durationMs}ms`;
    } catch (e: unknown) {
      if (e instanceof Error && e.name === "SB24AuthError") {
        status = "AUTH_FAILED";
        message = e.message;
      } else if (e instanceof Error && (e.name === "SB24UrlError" || e.name === "SB24SessionExpiredError")) {
        status = "CONFIG_ERROR";
        message = e.message;
      } else {
        status = "CONFIG_ERROR";
        message = e instanceof Error ? e.message.slice(0, 200) : "Master authentication error";
      }
    }
  } else {
    status = "CONNECTED";
    message = `Server reachable (${attempt.durationMs}ms) — no master credentials stored to verify authentication`;
  }

  await prisma.sB24Config.update({
    where: { team: team as never },
    data: {
      connectionStatus: status,
      statusMessage: message,
      lastConnectionAttempt: new Date(),
      lastSuccessfulConnect: status === "CONNECTED" ? new Date() : undefined,
      lastAuthFailure: status === "AUTH_FAILED" ? new Date() : undefined,
      responseTimeMs: attempt.durationMs ?? null,
      lastConnectionError: status === "CONNECTED" ? null : message,
    },
  });

  await logConnection({
    configId: cfg.id,
    team,
    action: "TEST",
    status: status === "CONNECTED" ? "OK" : "FAIL",
    message,
    durationMs: attempt.durationMs ?? null,
  });

  return {
    reachable: true,
    status: attempt.status,
    durationMs: attempt.durationMs,
    // Surface the real auth outcome — a reachable server with a failed
    // master login is NOT a success signal for the admin UI.
    authState: status,
    message,
    nextAction: "READY_FOR_VERIFIED_AUTH",
  };
}

// ---------------------------------------------------------------------------
// Enable / disable
// ---------------------------------------------------------------------------

export async function setIntegrationEnabled(team: string, enabled: boolean, adminId: string, adminName: string) {
  const cfg = await getConfigForTeam(team);
  if (!cfg) throw new Error("No SB24 configuration for this team yet");

  const updated = await prisma.$transaction(async (tx) => {
    const u = await tx.sB24Config.update({
      where: { team: team as never },
      data: {
        integrationEnabled: enabled,
        // ENABLING must not fabricate "CONNECTED" — an enabled integration
        // whose server/login was never verified (or whose last state was
        // AUTH_FAILED) stays honestly unverified until a connection test
        // runs. CONFIG_ERROR + the status message direct the admin to test.
        connectionStatus: enabled ? CONNECTION_STATUS.CONFIG_ERROR : CONNECTION_STATUS.DISABLED,
        statusMessage: enabled
          ? "Integration enabled — run a connection test to verify the server and login"
          : "Integration disabled",
        lastConfigUpdate: new Date(),
        configVersion: { increment: 1 },
        updatedBy: adminId,
      },
      // Never return the encrypted password blob to callers (API responses).
      select: PUBLIC_CONFIG_FIELDS,
    });
    if (!enabled) {
      await tx.sB24AgentSession.updateMany({
        where: { team: team as never, status: "ACTIVE" },
        data: { status: "REVOKED", revokedAt: new Date(), revokedReason: "CONFIG_CHANGE" },
      });
    }
    return u;
  });

  await logConnection({
    configId: cfg.id,
    team,
    adminId,
    adminName,
    action: enabled ? "ENABLE" : "DISABLE",
    status: "OK",
    message: `Integration ${enabled ? "enabled" : "disabled"}${enabled ? "" : " — active agent sessions disconnected"}`,
  });
  return updated;
}

// ---------------------------------------------------------------------------
// Status aggregation for the summary cards
// ---------------------------------------------------------------------------

export interface StatusSummary {
  totalTeams: number;
  configured: number;
  connected: number;
  errors: number; // AUTH_FAILED | SESSION_EXPIRED | SERVER_UNAVAILABLE | CONFIG_ERROR
  notConfigured: number;
}

export async function getStatusSummary(): Promise<StatusSummary> {
  const teams = await listAllTeams();
  const configs = await prisma.sB24Config.findMany();
  const withCfg = configs.filter((c) => c.serverUrl || c.masterUsername);
  const connected = configs.filter((c) => c.integrationEnabled && c.connectionStatus === "CONNECTED").length;
  const errors = configs.filter((c) =>
    ["AUTH_FAILED", "SESSION_EXPIRED", "SERVER_UNAVAILABLE", "CONFIG_ERROR"].includes(c.connectionStatus)
  ).length;
  return {
    totalTeams: teams.length,
    configured: withCfg.length,
    connected,
    errors,
    notConfigured: teams.length - withCfg.length,
  };
}
