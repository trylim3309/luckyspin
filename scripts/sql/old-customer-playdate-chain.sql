-- Additive columns for the old-customer day-by-day result chain (2026-12-01).
-- Apply with the target DB's DATABASE_URL. Never use `prisma db push` — it
-- wants to drop the manual backup table _backup_player_teams_20261115.
ALTER TABLE "OldCustomer" ADD COLUMN IF NOT EXISTS "previousPlayDate" TIMESTAMP(3);
ALTER TABLE "OldCustomerActivity" ADD COLUMN IF NOT EXISTS "lastPlayDate" TIMESTAMP(3);
