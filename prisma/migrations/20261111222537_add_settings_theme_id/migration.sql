-- CreateEnum
CREATE TYPE "ThemeId" AS ENUM ('aurora', 'ember', 'mist');

-- AlterTable
ALTER TABLE "UserSettings" ADD COLUMN     "themeId" "ThemeId" NOT NULL DEFAULT 'aurora';
