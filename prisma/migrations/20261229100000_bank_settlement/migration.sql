-- Bank Balance + Settlement columns for SB24Verification. Additive only.
ALTER TABLE "SB24Verification" ADD COLUMN "bankAmountUsd" DOUBLE PRECISION;
ALTER TABLE "SB24Verification" ADD COLUMN "bankAmountKhr" DOUBLE PRECISION;
ALTER TABLE "SB24Verification" ADD COLUMN "bankExtraKhr" DOUBLE PRECISION;
ALTER TABLE "SB24Verification" ADD COLUMN "settleType" TEXT;
ALTER TABLE "SB24Verification" ADD COLUMN "settleUsd" DOUBLE PRECISION;
ALTER TABLE "SB24Verification" ADD COLUMN "settleKhr" DOUBLE PRECISION;
