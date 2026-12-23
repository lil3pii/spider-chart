-- Seventh theme identity: Cosmos (deep space, with a galaxy ring around the chart).
ALTER TYPE "ThemeId" ADD VALUE 'cosmos';

-- Daily tasks appearance: which mark lands on the task box when it is ticked, and the heart colour.
CREATE TYPE "TaskTickStyle" AS ENUM ('check', 'popcorn', 'heart', 'bat', 'spider', 'slash', 'bomb');

ALTER TABLE "UserSettings" ADD COLUMN "taskTickStyle" "TaskTickStyle" NOT NULL DEFAULT 'check';
ALTER TABLE "UserSettings" ADD COLUMN "taskHeartColor" VARCHAR(7) NOT NULL DEFAULT '#F43F5E';
