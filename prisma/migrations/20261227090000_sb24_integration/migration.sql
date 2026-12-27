-- SB24 partner integration (see prisma/schema.prisma comments and docs/SB24.md).
-- Additive only: new tables, no changes to existing rows or tables.

-- CreateTable
CREATE TABLE "SB24Config" (
    "id" TEXT NOT NULL,
    "team" "Team" NOT NULL,
    "provider" TEXT NOT NULL DEFAULT 'SB24',
    "serverUrl" TEXT,
    "apiBaseUrl" TEXT,
    "authEndpoint" TEXT,
    "reportEndpoint" TEXT,
    "authMethod" TEXT NOT NULL DEFAULT 'FORM',
    "timeoutMs" INTEGER NOT NULL DEFAULT 20000,
    "masterUsername" TEXT,
    "masterPasswordEnc" TEXT,
    "integrationEnabled" BOOLEAN NOT NULL DEFAULT false,
    "connectionStatus" TEXT NOT NULL DEFAULT 'NOT_CONFIGURED',
    "statusMessage" TEXT,
    "lastConnectionAttempt" TIMESTAMP(3),
    "lastSuccessfulConnect" TIMESTAMP(3),
    "lastAuthFailure" TIMESTAMP(3),
    "lastConfigUpdate" TIMESTAMP(3),
    "lastConnectionError" TEXT,
    "responseTimeMs" INTEGER,
    "configVersion" INTEGER NOT NULL DEFAULT 1,
    "updatedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SB24Config_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SB24ConnectionLog" (
    "id" TEXT NOT NULL,
    "configId" TEXT NOT NULL,
    "team" "Team" NOT NULL,
    "adminId" TEXT,
    "adminName" TEXT,
    "action" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "message" TEXT,
    "durationMs" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SB24ConnectionLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SB24AgentSession" (
    "id" TEXT NOT NULL,
    "adminUserId" TEXT NOT NULL,
    "adminName" TEXT NOT NULL,
    "team" "Team" NOT NULL,
    "agentUsername" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "providerState" TEXT,
    "configVersion" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastUsedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "revokedReason" TEXT,

    CONSTRAINT "SB24AgentSession_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SB24Config_team_key" ON "SB24Config"("team");

-- CreateIndex
CREATE INDEX "SB24Config_connectionStatus_idx" ON "SB24Config"("connectionStatus");

-- CreateIndex
CREATE INDEX "SB24ConnectionLog_configId_createdAt_idx" ON "SB24ConnectionLog"("configId", "createdAt");

-- CreateIndex
CREATE INDEX "SB24ConnectionLog_team_createdAt_idx" ON "SB24ConnectionLog"("team", "createdAt");

-- CreateIndex
CREATE INDEX "SB24ConnectionLog_createdAt_idx" ON "SB24ConnectionLog"("createdAt");

-- CreateIndex
CREATE INDEX "SB24AgentSession_adminUserId_status_idx" ON "SB24AgentSession"("adminUserId", "status");

-- CreateIndex
CREATE INDEX "SB24AgentSession_team_status_idx" ON "SB24AgentSession"("team", "status");

-- CreateIndex
CREATE INDEX "SB24AgentSession_expiresAt_idx" ON "SB24AgentSession"("expiresAt");

-- AddForeignKey
ALTER TABLE "SB24ConnectionLog" ADD CONSTRAINT "SB24ConnectionLog_configId_fkey" FOREIGN KEY ("configId") REFERENCES "SB24Config"("id") ON DELETE CASCADE ON UPDATE CASCADE;
