-- Database rules that Prisma cannot express in schema.prisma: CHECK constraints and partial unique indexes.
-- They are part of the migration history on purpose, so every reset, CI run and deployment gets them.
-- Reasoning for each rule: docs/DATABASE.md sections 1 and 6.


-- Field: bounded values, no self-parent, hard depth ceiling (the configurable limit is enforced by the service).
ALTER TABLE "Field" ADD CONSTRAINT "Field_difficulty_range" CHECK ("difficulty" BETWEEN 1 AND 10);
ALTER TABLE "Field" ADD CONSTRAINT "Field_importance_range" CHECK ("importanceWeight" BETWEEN 0.5 AND 2);
ALTER TABLE "Field" ADD CONSTRAINT "Field_selfWeight_range" CHECK ("selfWeight" IS NULL OR "selfWeight" BETWEEN 0 AND 1);
ALTER TABLE "Field" ADD CONSTRAINT "Field_depth_range" CHECK ("depth" BETWEEN 0 AND 10);
ALTER TABLE "Field" ADD CONSTRAINT "Field_no_self_parent" CHECK ("parentId" IS NULL OR "parentId" <> "id");
ALTER TABLE "Field" ADD CONSTRAINT "Field_color_format" CHECK ("color" ~ '^#[0-9a-fA-F]{6}$');
-- Unique name among active siblings, case-insensitive; NULL parent (top level) treated as one group.
CREATE UNIQUE INDEX "Field_userId_parent_name_active_key"
  ON "Field" ("userId", COALESCE("parentId", '00000000-0000-0000-0000-000000000000'::uuid), lower("name"))
  WHERE "archivedAt" IS NULL;

-- ScoreEntry: score and assessment consistency.
ALTER TABLE "ScoreEntry" ADD CONSTRAINT "ScoreEntry_score_range" CHECK ("computedScore" IS NULL OR "computedScore" BETWEEN 0 AND 10);
ALTER TABLE "ScoreEntry" ADD CONSTRAINT "ScoreEntry_difficulty_range" CHECK ("difficultyApplied" BETWEEN 1 AND 10);
ALTER TABLE "ScoreEntry" ADD CONSTRAINT "ScoreEntry_confidence_range" CHECK ("confidence" BETWEEN 0 AND 1);
ALTER TABLE "ScoreEntry" ADD CONSTRAINT "ScoreEntry_partial_ratio_buckets" CHECK ("partialRatio" IS NULL OR "partialRatio" IN (0.25, 0.5, 0.75));
ALTER TABLE "ScoreEntry" ADD CONSTRAINT "ScoreEntry_partial_iff_ratio" CHECK (("completion" = 'partial') = ("partialRatio" IS NOT NULL));
-- One live entry per activity and field; rejected and superseded rows keep history without blocking a new entry.
CREATE UNIQUE INDEX "ScoreEntry_activity_field_live_key"
  ON "ScoreEntry" ("activityEventId", "fieldId")
  WHERE "status" NOT IN ('rejected', 'superseded');

-- DailySnapshot: derived values stay on the fixed scale.
ALTER TABLE "DailySnapshot" ADD CONSTRAINT "DailySnapshot_trend_range" CHECK ("trendScore" BETWEEN 0 AND 10);
ALTER TABLE "DailySnapshot" ADD CONSTRAINT "DailySnapshot_raw_range" CHECK ("rawTrendScore" BETWEEN 0 AND 10);
ALTER TABLE "DailySnapshot" ADD CONSTRAINT "DailySnapshot_confidence_range" CHECK ("confidence" BETWEEN 0 AND 1);
ALTER TABLE "DailySnapshot" ADD CONSTRAINT "DailySnapshot_rollup_range" CHECK ("rollupScore" IS NULL OR "rollupScore" BETWEEN 0 AND 10);

-- ProviderConnection: at most one default connection per user.
CREATE UNIQUE INDEX "ProviderConnection_userId_default_key" ON "ProviderConnection" ("userId") WHERE "isDefault";

-- ModelPricingRecord: valid validity window.
ALTER TABLE "ModelPricingRecord" ADD CONSTRAINT "ModelPricingRecord_window" CHECK ("effectiveTo" IS NULL OR "effectiveTo" > "effectiveFrom");
