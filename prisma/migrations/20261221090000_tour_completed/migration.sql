-- The guided tour is shown once. Null means "never seen"; a timestamp means finished or dismissed.
-- Additive and nullable, so existing accounts keep working without a backfill.
ALTER TABLE "UserSettings" ADD COLUMN "tourCompletedAt" TIMESTAMPTZ(6);
