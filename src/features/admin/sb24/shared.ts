"use client";

// Shared bits for the SB24 feature pages (statuses, badges, formatting).

export interface PublicSB24Config {
  id: string | null;
  team: string;
  provider: string | null;
  serverUrl: string | null;
  apiBaseUrl: string | null;
  authEndpoint: string | null;
  reportEndpoint: string | null;
  authMethod: string | null;
  timeoutMs: number | null;
  masterUsername: string | null;
  integrationEnabled: boolean | null;
  connectionStatus: string | null;
  statusMessage: string | null;
  lastConnectionAttempt: string | null;
  lastSuccessfulConnect: string | null;
  lastAuthFailure: string | null;
  lastConfigUpdate: string | null;
  lastConnectionError: string | null;
  responseTimeMs: number | null;
  configVersion: number | null;
  updatedBy: string | null;
}

export interface SB24StatusSummary {
  totalTeams: number;
  configured: number;
  connected: number;
  errors: number;
  notConfigured: number;
}

export interface AgentSessionInfo {
  id: string;
  team: string;
  agentUsername: string;
  createdAt: string;
  expiresAt: string;
}

export const CONNECTION_STATUSES = [
  "NOT_CONFIGURED",
  "TESTING",
  "CONNECTED",
  "AUTH_FAILED",
  "SESSION_EXPIRED",
  "SERVER_UNAVAILABLE",
  "CONFIG_ERROR",
  "DISABLED",
] as const;

export function statusBadge(status: string | null | undefined): { label: string; className: string; dot: string } {
  switch ((status || "NOT_CONFIGURED").toUpperCase()) {
    case "CONNECTED":
      return {
        label: "Connected",
        className: "bg-[#ECFDF5] text-[#047857] border border-[#A7F3D0]",
        dot: "bg-[#10B981]",
      };
    case "TESTING":
      return {
        label: "Testing…",
        className: "bg-[#EFF6FF] text-[#1D4ED8] border border-[#BFDBFE]",
        dot: "bg-[#3B82F6] animate-pulse",
      };
    case "AUTH_FAILED":
      return {
        label: "Authentication Failed",
        className: "bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA]",
        dot: "bg-[#EF4444]",
      };
    case "SESSION_EXPIRED":
      return {
        label: "Session Expired",
        className: "bg-[#FFF7ED] text-[#C2410C] border border-[#FED7AA]",
        dot: "bg-[#F97316]",
      };
    case "SERVER_UNAVAILABLE":
      return {
        label: "Server Unavailable",
        className: "bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA]",
        dot: "bg-[#EF4444]",
      };
    case "CONFIG_ERROR":
      return {
        label: "Configuration Error",
        className: "bg-[#FEFCE8] text-[#A16207] border border-[#FDE68A]",
        dot: "bg-[#EAB308]",
      };
    case "DISABLED":
      return {
        label: "Disabled",
        className: "bg-[#F4F5F7] text-[#6B7280] border border-[#E2E8F0]",
        dot: "bg-[#9CA3AF]",
      };
    default:
      return {
        label: "Not Configured",
        className: "bg-[#F4F5F7] text-[#6B7280] border border-[#E2E8F0]",
        dot: "bg-[#CBD5E1]",
      };
  }
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString(undefined, {
    year: "numeric", month: "short", day: "2-digit",
    hour: "2-digit", minute: "2-digit",
  });
}

/** yyyy-mm-dd for the provider side (UTC+7 business day). */
export function providerToday(): string {
  return new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export function shiftDate(dateStr: string, days: number): string {
  return new Date(new Date(dateStr + "T00:00:00Z").getTime() + days * 86_400_000)
    .toISOString()
    .slice(0, 10);
}

/**
 * LAST WEEK as provider business days (Asia/Phnom_Penh, UTC+7), Monday 00:00
 * → Sunday 23:59 — the same Monday-anchored week convention used across the
 * admin area (customers/dashboard week stats). Returns provider date strings
 * (yyyy-mm-dd): start = previous Monday, end = the Sunday before this Monday.
 */
export function lastProviderWeek(): { start: string; end: string } {
  const cd = new Date(Date.now() + 7 * 60 * 60 * 1000); // provider business day now
  const daysSinceMonday = (cd.getUTCDay() + 6) % 7; // Mon..Sun → 0..6
  const base = Date.UTC(cd.getUTCFullYear(), cd.getUTCMonth(), cd.getUTCDate());
  const prevMonday = base - (daysSinceMonday + 7) * 86_400_000;
  return {
    start: new Date(prevMonday).toISOString().slice(0, 10),
    end: new Date(prevMonday + 6 * 86_400_000).toISOString().slice(0, 10),
  };
}
