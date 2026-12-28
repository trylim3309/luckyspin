-- Verification Results (លទ្ធផលផ្ទៀងផ្ទាត់) — additive, non-destructive.

-- CreateTable
CREATE TABLE "SB24Verification" (
    "id" TEXT NOT NULL,
    "team" "Team" NOT NULL,
    "agentUsername" TEXT NOT NULL,
    "reportKey" TEXT NOT NULL,
    "rangeStart" TEXT NOT NULL,
    "rangeEnd" TEXT NOT NULL,
    "systemOpeningUsd" DOUBLE PRECISION,
    "systemOpeningKhr" DOUBLE PRECISION,
    "systemClosingUsd" DOUBLE PRECISION,
    "systemClosingKhr" DOUBLE PRECISION,
    "adjustmentUsd" DOUBLE PRECISION,
    "adjustmentKhr" DOUBLE PRECISION,
    "reportAmountUsd" DOUBLE PRECISION,
    "reportAmountKhr" DOUBLE PRECISION,
    "calculatedUsd" DOUBLE PRECISION,
    "calculatedKhr" DOUBLE PRECISION,
    "verificationDiffUsd" DOUBLE PRECISION,
    "verificationDiffKhr" DOUBLE PRECISION,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "updatedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SB24Verification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SB24VerificationAudit" (
    "id" TEXT NOT NULL,
    "verificationId" TEXT NOT NULL,
    "adminName" TEXT,
    "changed" TEXT,
    "snapshot" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SB24VerificationAudit_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SB24Verification_team_agentUsername_reportKey_key" ON "SB24Verification"("team", "agentUsername", "reportKey");

-- CreateIndex
CREATE INDEX "SB24Verification_team_reportKey_idx" ON "SB24Verification"("team", "reportKey");

-- CreateIndex
CREATE INDEX "SB24VerificationAudit_verificationId_createdAt_idx" ON "SB24VerificationAudit"("verificationId", "createdAt");

-- AddForeignKey
ALTER TABLE "SB24VerificationAudit" ADD CONSTRAINT "SB24VerificationAudit_verificationId_fkey" FOREIGN KEY ("verificationId") REFERENCES "SB24Verification"("id") ON DELETE CASCADE ON UPDATE CASCADE;
