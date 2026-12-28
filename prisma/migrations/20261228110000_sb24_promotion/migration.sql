-- Promotion / លុយថែម — admin-typed per-row manual entries for the SB24 Daily
-- Reports ledger (KHR only, whole riel).
CREATE TABLE "SB24Promotion" (
    "id" TEXT NOT NULL,
    "team" "Team" NOT NULL,
    "agentUsername" TEXT NOT NULL,
    "txId" TEXT NOT NULL,
    "account" TEXT NOT NULL,
    "khr" DOUBLE PRECISION,
    "updatedBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SB24Promotion_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "SB24Promotion_team_agentUsername_idx" ON "SB24Promotion"("team", "agentUsername");
CREATE UNIQUE INDEX "SB24Promotion_team_agentUsername_txId_key" ON "SB24Promotion"("team", "agentUsername", "txId");
