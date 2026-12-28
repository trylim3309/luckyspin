// SB24 Verification Results service (លទ្ធផលផ្ទៀងផ្ទាត់).
//
// Exact business formulas (confirmed via the worked examples in the spec):
//   Step 1  System Balance Difference = System Opening − System Closing
//   Step 2  Adjustment (manual input — the provider API has no such field;
//           verified from the portal's own contract 2026-12-27/28)
//   Step 3  Final Calculated Balance  = System Balance Difference − Adjustment
//   Step 4  Verification Difference   = Final Calculated Balance − Report Amount
//
// Statuses: difference === 0 → MATCHED (ត្រឹមត្រូវ) · !== 0 → MISMATCH
// (មិនត្រូវគ្នា, signed display) · required data missing → PENDING
// (រង់ចាំផ្ទៀងផ្ទាត់). Missing inputs are NEVER treated as zero.
//
// Integer-domain math only: USD in cents, KHR in whole riel (the provider's
// KHR data is whole-riel; doubles represent these exactly up to 2^53).
// USD ↔ KHR are never combined or converted.
//
// Persistence: one row per (team, agent, reportKey); every save recomputes
// server-side (frontend results are never trusted) and appends an audit row.

import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";

export interface VerificationInputs {
  systemOpeningUsd: number | null; // cents
  systemClosingUsd: number | null; // cents
  systemOpeningKhr: number | null; // whole riel
  systemClosingKhr: number | null; // whole riel
  adjustmentUsd: number | null;
  adjustmentKhr: number | null;
  reportAmountUsd: number | null;
  reportAmountKhr: number | null;
  reportAvailable: boolean; // false → មិនអាចទាញយករបាយការណ៍ state
}

export interface SideResult {
  systemDiff: number | null;
  calculated: number | null;
  verificationDiff: number | null;
  status: "MATCHED" | "MISMATCH" | "PENDING";
}

/** Pure per-currency verification. Integer units in, integer units out. */
export function computeSide(input: {
  systemOpening: number | null;
  systemClosing: number | null;
  adjustment: number | null;
  reportAmount: number | null;
  reportAvailable: boolean;
}): SideResult {
  const { systemOpening, systemClosing, adjustment, reportAmount, reportAvailable } = input;
  const hasSystemPair = systemOpening != null && systemClosing != null;
  const hasCalculated = hasSystemPair; // SystemDiff requires BOTH system balances
  const hasFinal = hasCalculated && adjustment != null;
  const hasVerified = hasFinal && reportAvailable && reportAmount != null;

  if (!hasVerified) {
    return {
      systemDiff: hasSystemPair ? round0(systemOpening! - systemClosing!) : null,
      calculated: hasFinal ? round0(systemDiffRaw(systemOpening!, systemClosing!) - adjustment!) : null,
      verificationDiff: null,
      status: "PENDING",
    };
  }

  const systemDiff = round0(systemOpening! - systemClosing!);
  const calculated = round0(systemDiff - adjustment!);
  const verificationDiff = round0(calculated - reportAmount!);
  return {
    systemDiff, calculated, verificationDiff,
    status: verificationDiff === 0 ? "MATCHED" : "MISMATCH",
  };
}

const round0 = (v: number) => (Object.is(v, -0) ? 0 : Math.round(v));
const systemDiffRaw = (a: number, b: number) => a - b;

export interface SavedVerification {
  id: string;
  systemOpeningUsd: number | null;
  systemOpeningKhr: number | null;
  systemClosingUsd: number | null;
  systemClosingKhr: number | null;
  adjustmentUsd: number | null;
  adjustmentKhr: number | null;
  reportAmountUsd: number | null;
  reportAmountKhr: number | null;
  calculatedUsd: number | null;
  calculatedKhr: number | null;
  verificationDiffUsd: number | null;
  verificationDiffKhr: number | null;
  status: string;
  updatedAt: string;
  audits: { id: string; adminName: string | null; changed: string | null; createdAt: string }[];
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

export async function loadVerification(
  team: string,
  agentUsername: string,
  reportKey: string
): Promise<SavedVerification | null> {
  const row = await prisma.sB24Verification.findUnique({
    where: { team_agentUsername_reportKey: { team: team as never, agentUsername, reportKey } },
    include: {
      audits: { orderBy: { createdAt: "desc" as const }, take: 20, select: { id: true, adminName: true, changed: true, createdAt: true } },
    },
  });
  if (!row) return null;
  return {
    id: row.id,
    systemOpeningUsd: num(row.systemOpeningUsd),
    systemOpeningKhr: num(row.systemOpeningKhr),
    systemClosingUsd: num(row.systemClosingUsd),
    systemClosingKhr: num(row.systemClosingKhr),
    adjustmentUsd: num(row.adjustmentUsd),
    adjustmentKhr: num(row.adjustmentKhr),
    reportAmountUsd: num(row.reportAmountUsd),
    reportAmountKhr: num(row.reportAmountKhr),
    calculatedUsd: num(row.calculatedUsd),
    calculatedKhr: num(row.calculatedKhr),
    verificationDiffUsd: num(row.verificationDiffUsd),
    verificationDiffKhr: num(row.verificationDiffKhr),
    status: row.status,
    updatedAt: row.updatedAt.toISOString(),
    audits: row.audits.map((a) => ({ id: a.id, adminName: a.adminName, changed: a.changed, createdAt: a.createdAt.toISOString() })),
  };
}

export interface SaveVerificationInput {
  team: string;
  agentUsername: string;
  reportKey: string;
  rangeStart: string;
  rangeEnd: string;
  updatedBy: string;
  adminName: string;
  systemOpeningUsd: number | null;
  systemOpeningKhr: number | null;
  systemClosingUsd: number | null;
  systemClosingKhr: number | null;
  adjustmentUsd: number | null;
  adjustmentKhr: number | null;
  reportAmountUsd: number | null;
  reportAmountKhr: number | null;
  reportAvailable: boolean;
}

export async function saveVerification(input: SaveVerificationInput): Promise<SavedVerification> {
  const usd = computeSide({
    systemOpening: input.systemOpeningUsd,
    systemClosing: input.systemClosingUsd,
    adjustment: input.adjustmentUsd,
    reportAmount: input.reportAmountUsd,
    reportAvailable: input.reportAvailable,
  });
  const khr = computeSide({
    systemOpening: input.systemOpeningKhr,
    systemClosing: input.systemClosingKhr,
    adjustment: input.adjustmentKhr,
    reportAmount: input.reportAmountKhr,
    reportAvailable: input.reportAvailable,
  });

  // Aggregated record-level status: a real discrepancy must never read as
  // "pending" — MISMATCH dominates, then PENDING, else MATCHED.
  const status =
    usd.status === "MISMATCH" || khr.status === "MISMATCH" ? "MISMATCH"
    : usd.status === "PENDING" || khr.status === "PENDING" ? "PENDING"
    : "MATCHED";

  const data: Prisma.SB24VerificationUncheckedUpdateInput & Prisma.SB24VerificationUncheckedCreateInput = {
    team: input.team as never,
    agentUsername: input.agentUsername,
    reportKey: input.reportKey,
    rangeStart: input.rangeStart,
    rangeEnd: input.rangeEnd,
    systemOpeningUsd: input.systemOpeningUsd,
    systemOpeningKhr: input.systemOpeningKhr,
    systemClosingUsd: input.systemClosingUsd,
    systemClosingKhr: input.systemClosingKhr,
    adjustmentUsd: input.adjustmentUsd,
    adjustmentKhr: input.adjustmentKhr,
    reportAmountUsd: input.reportAmountUsd,
    reportAmountKhr: input.reportAmountKhr,
    calculatedUsd: usd.calculated,
    calculatedKhr: khr.calculated,
    verificationDiffUsd: usd.verificationDiff,
    verificationDiffKhr: khr.verificationDiff,
    status,
    updatedBy: input.updatedBy,
  };

  const existing = await prisma.sB24Verification.findUnique({
    where: { team_agentUsername_reportKey: { team: input.team as never, agentUsername: input.agentUsername, reportKey: input.reportKey } },
    select: { id: true, systemOpeningUsd: true, systemOpeningKhr: true, systemClosingUsd: true, systemClosingKhr: true, adjustmentUsd: true, adjustmentKhr: true },
  });

  const changedFields: string[] = [];
  if (existing) {
    for (const f of ["systemOpeningUsd", "systemOpeningKhr", "systemClosingUsd", "systemClosingKhr", "adjustmentUsd", "adjustmentKhr"] as const) {
      if (num(existing[f]) !== num(data[f])) changedFields.push(f);
    }
  } else {
    changedFields.push("created");
  }

  const row = await prisma.sB24Verification.upsert({
    where: { team_agentUsername_reportKey: { team: input.team as never, agentUsername: input.agentUsername, reportKey: input.reportKey } },
    update: data,
    create: data,
  });

  if (changedFields.length > 0) {
    await prisma.sB24VerificationAudit.create({
      data: {
        verificationId: row.id,
        adminName: input.adminName,
        changed: changedFields.join(","),
        snapshot: JSON.stringify({
          systemOpeningUsd: input.systemOpeningUsd, systemOpeningKhr: input.systemOpeningKhr,
          systemClosingUsd: input.systemClosingUsd, systemClosingKhr: input.systemClosingKhr,
          adjustmentUsd: input.adjustmentUsd, adjustmentKhr: input.adjustmentKhr,
          calculatedUsd: usd.calculated, calculatedKhr: khr.calculated,
          verificationDiffUsd: usd.verificationDiff, verificationDiffKhr: khr.verificationDiff,
          status,
        }),
      },
    });
  }

  const saved = await loadVerification(input.team, input.agentUsername, input.reportKey);
  return saved as SavedVerification;
}
