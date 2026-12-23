// Profile and settings use cases. Every query is scoped by userId (threat T1); rows are created lazily.
import type { Profile, Settings } from "@/contracts";
import type { UpdateProfileRequest, UpdateSettingsRequest } from "@/contracts/account";
import { getDb } from "@/lib/db/client";
import { HttpError } from "@/lib/http/errors";
import { DEFAULT_PRIMARY, DEFAULT_SECONDARY, isAccessibleOnSurfaces } from "@/lib/theme/appearance";

type ProfileRow = NonNullable<Awaited<ReturnType<ReturnType<typeof getDb>["userProfile"]["findUnique"]>>>;
type SettingsRow = NonNullable<Awaited<ReturnType<ReturnType<typeof getDb>["userSettings"]["findUnique"]>>>;

export function toProfileDto(row: ProfileRow): Profile {
  return {
    displayName: row.displayName,
    preferredLanguage: row.preferredLanguage,
    timezone: row.timezone,
    aboutMe: row.aboutMe,
    mainPurpose: row.mainPurpose,
    shortTermGoals: row.shortTermGoals,
    longTermGoals: row.longTermGoals,
    habitsToStrengthen: row.habitsToStrengthen,
    areasToChange: row.areasToChange,
    feedbackStyle: row.feedbackStyle,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toSettingsDto(row: SettingsRow): Settings {
  return {
    theme: row.theme,
    themeId: row.themeId,
    taskTickStyle: row.taskTickStyle,
    taskHeartColor: row.taskHeartColor,
    primaryColor: row.primaryColor,
    secondaryColor: row.secondaryColor,
    fontFamily: row.fontFamily,
    reducedMotion: row.reducedMotion,
    confirmPolicy: row.confirmPolicy,
    tourCompletedAt: row.tourCompletedAt ? row.tourCompletedAt.toISOString() : null,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function getProfile(userId: string, fallbackName?: string): Promise<Profile> {
  // Concurrent first renders (link prefetch + navigation) must not race the lazy creation:
  // INSERT ... ON CONFLICT DO NOTHING is atomic, then the row is read.
  const db = getDb();
  await db.userProfile.createMany({ data: [{ userId, displayName: fallbackName ?? null }], skipDuplicates: true });
  const row = await db.userProfile.findUnique({ where: { userId } });
  if (!row) throw new Error("profile row missing after create");
  return toProfileDto(row);
}

export async function updateProfile(userId: string, input: UpdateProfileRequest): Promise<Profile> {
  // Absent keys stay untouched; explicit null clears a nullable field.
  const row = await getDb().userProfile.upsert({
    where: { userId },
    update: input,
    create: { userId, ...input },
  });
  return toProfileDto(row);
}

export async function getSettings(userId: string): Promise<Settings> {
  // Same race-safe lazy creation as getProfile (layout and page render concurrently).
  const db = getDb();
  await db.userSettings.createMany({ data: [{ userId }], skipDuplicates: true });
  const row = await db.userSettings.findUnique({ where: { userId } });
  if (!row) throw new Error("settings row missing after create");
  return toSettingsDto(row);
}

export async function updateSettings(userId: string, input: UpdateSettingsRequest): Promise<Settings> {
  // Custom colors are applied to both theme surfaces, so they must stay readable on each of them (Phase 8).
  for (const key of ["primaryColor", "secondaryColor"] as const) {
    const value = input[key];
    // The stored defaults are exempt: they keep the theme tokens authoritative (D-73).
    if (value === undefined || value === DEFAULT_PRIMARY || value === DEFAULT_SECONDARY) continue;
    if (!isAccessibleOnSurfaces(value.toLowerCase())) {
      throw new HttpError("validation-error", `Color ${value} is not readable on both theme surfaces`, [
        { field: key, message: "Pick a color with at least 3:1 contrast on the light and the dark surface", code: "COLOR_UNREADABLE" },
      ]);
    }
  }
  const row = await getDb().userSettings.upsert({ where: { userId }, update: input, create: { userId, ...input } });
  return toSettingsDto(row);
}
