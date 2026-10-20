-- Baseline migration. Derived from prisma/schema.prisma with Prisma's DDL conventions (names, ordering).
-- Verify against the schema at any time: `npx prisma migrate dev` must report that the database is already in sync.

-- CreateEnum
CREATE TYPE "FeedbackStyle" AS ENUM ('direct', 'balanced', 'gentle');

-- CreateEnum
CREATE TYPE "Theme" AS ENUM ('light', 'dark', 'system');

-- CreateEnum
CREATE TYPE "FontFamily" AS ENUM ('system', 'sans', 'serif', 'mono');

-- CreateEnum
CREATE TYPE "ReducedMotion" AS ENUM ('system', 'on', 'off');

-- CreateEnum
CREATE TYPE "ConfirmPolicy" AS ENUM ('ask_always');

-- CreateEnum
CREATE TYPE "ProviderId" AS ENUM ('openrouter', 'openai', 'anthropic', 'gemini');

-- CreateEnum
CREATE TYPE "ConnectionStatus" AS ENUM ('untested', 'valid', 'invalid', 'rate_limited', 'error');

-- CreateEnum
CREATE TYPE "ContextBreadth" AS ENUM ('current_conversation', 'memory_summary', 'broader_relevant');

-- CreateEnum
CREATE TYPE "ProviderErrorCode" AS ENUM ('invalid_key', 'rate_limited', 'model_unavailable', 'timeout', 'provider_error', 'bad_request', 'network_error');

-- CreateEnum
CREATE TYPE "StructuredOutputSupport" AS ENUM ('verified', 'unknown', 'unsupported');

-- CreateEnum
CREATE TYPE "MessageRole" AS ENUM ('user', 'assistant');

-- CreateEnum
CREATE TYPE "MessageStatus" AS ENUM ('received', 'analyzed', 'analysis_failed');

-- CreateEnum
CREATE TYPE "TurnValidationStatus" AS ENUM ('valid', 'repaired', 'invalid');

-- CreateEnum
CREATE TYPE "MemoryCategory" AS ENUM ('profile', 'goal', 'conversation', 'activity', 'long_term_summary', 'field_history');

-- CreateEnum
CREATE TYPE "MemorySource" AS ENUM ('user_stated', 'user_confirmed', 'ai_suggested', 'system');

-- CreateEnum
CREATE TYPE "MemoryStatus" AS ENUM ('pending', 'confirmed');

-- CreateEnum
CREATE TYPE "Completion" AS ENUM ('complete', 'partial', 'missed', 'unknown', 'excused');

-- CreateEnum
CREATE TYPE "Expectation" AS ENUM ('scheduled', 'committed', 'planned_rest', 'none');

-- CreateEnum
CREATE TYPE "ExcuseCategory" AS ENUM ('illness', 'injury', 'emergency', 'fatigue', 'other');

-- CreateEnum
CREATE TYPE "ScoreStatus" AS ENUM ('proposed', 'confirmed', 'rejected', 'flagged', 'superseded', 'excused');

-- CreateEnum
CREATE TYPE "ActivityStatus" AS ENUM ('proposed', 'confirmed', 'rejected');

-- CreateEnum
CREATE TYPE "ActivitySource" AS ENUM ('ai', 'manual');

-- CreateEnum
CREATE TYPE "UsageOperation" AS ENUM ('conversation', 'extraction', 'analysis', 'repair');

-- CreateEnum
CREATE TYPE "CostBasis" AS ENUM ('actual', 'estimated', 'none');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "emailVerified" BOOLEAN NOT NULL DEFAULT false,
    "image" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Session" (
    "id" TEXT NOT NULL,
    "expiresAt" TIMESTAMPTZ(6) NOT NULL,
    "token" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "userId" TEXT NOT NULL,
    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Account" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "providerId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "accessToken" TEXT,
    "refreshToken" TEXT,
    "idToken" TEXT,
    "accessTokenExpiresAt" TIMESTAMPTZ(6),
    "refreshTokenExpiresAt" TIMESTAMPTZ(6),
    "scope" TEXT,
    "password" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "Account_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Verification" (
    "id" TEXT NOT NULL,
    "identifier" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "expiresAt" TIMESTAMPTZ(6) NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "Verification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserProfile" (
    "userId" TEXT NOT NULL,
    "displayName" VARCHAR(80),
    "preferredLanguage" VARCHAR(20) NOT NULL DEFAULT 'en',
    "timezone" VARCHAR(64) NOT NULL DEFAULT 'UTC',
    "aboutMe" VARCHAR(2000),
    "mainPurpose" VARCHAR(2000),
    "shortTermGoals" VARCHAR(2000),
    "longTermGoals" VARCHAR(2000),
    "habitsToStrengthen" VARCHAR(2000),
    "areasToChange" VARCHAR(2000),
    "feedbackStyle" "FeedbackStyle" NOT NULL DEFAULT 'balanced',
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "UserProfile_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "UserSettings" (
    "userId" TEXT NOT NULL,
    "theme" "Theme" NOT NULL DEFAULT 'system',
    "primaryColor" VARCHAR(7) NOT NULL DEFAULT '#125BA6',
    "secondaryColor" VARCHAR(7) NOT NULL DEFAULT '#5B6B7F',
    "fontFamily" "FontFamily" NOT NULL DEFAULT 'system',
    "reducedMotion" "ReducedMotion" NOT NULL DEFAULT 'system',
    "confirmPolicy" "ConfirmPolicy" NOT NULL DEFAULT 'ask_always',
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "UserSettings_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "ProviderConnection" (
    "id" UUID NOT NULL,
    "userId" TEXT NOT NULL,
    "provider" "ProviderId" NOT NULL,
    "label" VARCHAR(60) NOT NULL,
    "encryptedKey" TEXT NOT NULL,
    "keyVersion" INTEGER NOT NULL,
    "keyLast4" VARCHAR(4) NOT NULL,
    "status" "ConnectionStatus" NOT NULL DEFAULT 'untested',
    "lastError" "ProviderErrorCode",
    "lastValidatedAt" TIMESTAMPTZ(6),
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "defaultModelId" VARCHAR(200),
    "contextBreadth" "ContextBreadth" NOT NULL DEFAULT 'current_conversation',
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "ProviderConnection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ModelCatalog" (
    "id" UUID NOT NULL,
    "provider" "ProviderId" NOT NULL,
    "modelId" VARCHAR(200) NOT NULL,
    "displayName" VARCHAR(200) NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "capabilities" JSONB,
    "structuredOutput" "StructuredOutputSupport" NOT NULL DEFAULT 'unknown',
    "isFree" BOOLEAN,
    "maxContext" INTEGER,
    "fetchedAt" TIMESTAMPTZ(6),
    CONSTRAINT "ModelCatalog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ModelPricingRecord" (
    "id" UUID NOT NULL,
    "provider" "ProviderId" NOT NULL,
    "modelId" VARCHAR(200) NOT NULL,
    "inputPer1M" DECIMAL(12,6) NOT NULL,
    "outputPer1M" DECIMAL(12,6) NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "effectiveFrom" TIMESTAMPTZ(6) NOT NULL,
    "effectiveTo" TIMESTAMPTZ(6),
    "source" VARCHAR(300) NOT NULL,
    CONSTRAINT "ModelPricingRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Conversation" (
    "id" UUID NOT NULL,
    "userId" TEXT NOT NULL,
    "title" VARCHAR(120),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "Conversation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Message" (
    "id" UUID NOT NULL,
    "userId" TEXT NOT NULL,
    "conversationId" UUID NOT NULL,
    "role" "MessageRole" NOT NULL,
    "content" TEXT NOT NULL,
    "clientMessageId" UUID,
    "status" "MessageStatus" NOT NULL DEFAULT 'received',
    "provider" "ProviderId",
    "modelId" VARCHAR(200),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Message_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AiTurn" (
    "id" UUID NOT NULL,
    "userId" TEXT NOT NULL,
    "messageId" UUID NOT NULL,
    "schemaVersion" VARCHAR(30) NOT NULL,
    "validationStatus" "TurnValidationStatus" NOT NULL,
    "repairCount" INTEGER NOT NULL DEFAULT 0,
    "result" JSONB,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AiTurn_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MemoryItem" (
    "id" UUID NOT NULL,
    "userId" TEXT NOT NULL,
    "category" "MemoryCategory" NOT NULL,
    "content" VARCHAR(500) NOT NULL,
    "source" "MemorySource" NOT NULL,
    "status" "MemoryStatus" NOT NULL DEFAULT 'pending',
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "MemoryItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Field" (
    "id" UUID NOT NULL,
    "userId" TEXT NOT NULL,
    "parentId" UUID,
    "depth" INTEGER NOT NULL DEFAULT 0,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "name" VARCHAR(80) NOT NULL,
    "description" VARCHAR(500),
    "color" VARCHAR(7) NOT NULL,
    "difficulty" INTEGER NOT NULL DEFAULT 5,
    "importanceWeight" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "selfWeight" DOUBLE PRECISION,
    "goalText" VARCHAR(1000),
    "schedule" JSONB,
    "archivedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "Field_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FieldSettingsRevision" (
    "id" UUID NOT NULL,
    "userId" TEXT NOT NULL,
    "fieldId" UUID NOT NULL,
    "changedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "before" JSONB NOT NULL,
    "after" JSONB NOT NULL,
    CONSTRAINT "FieldSettingsRevision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ActivityEvent" (
    "id" UUID NOT NULL,
    "userId" TEXT NOT NULL,
    "messageId" UUID,
    "localDate" DATE NOT NULL,
    "occurredAt" TIMESTAMPTZ(6) NOT NULL,
    "description" VARCHAR(300) NOT NULL,
    "fingerprint" VARCHAR(64) NOT NULL,
    "status" "ActivityStatus" NOT NULL DEFAULT 'proposed',
    "source" "ActivitySource" NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "ActivityEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ScoreEntry" (
    "id" UUID NOT NULL,
    "userId" TEXT NOT NULL,
    "fieldId" UUID NOT NULL,
    "activityEventId" UUID NOT NULL,
    "localDate" DATE NOT NULL,
    "completion" "Completion" NOT NULL,
    "partialRatio" DOUBLE PRECISION,
    "expectation" "Expectation" NOT NULL,
    "excuseCategory" "ExcuseCategory",
    "difficultyApplied" INTEGER NOT NULL,
    "computedScore" DOUBLE PRECISION,
    "rulesVersion" VARCHAR(30) NOT NULL,
    "status" "ScoreStatus" NOT NULL,
    "reasoning" VARCHAR(600) NOT NULL,
    "evidence" JSONB NOT NULL,
    "confidence" DOUBLE PRECISION NOT NULL,
    "supersedesId" UUID,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "ScoreEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DailySnapshot" (
    "fieldId" UUID NOT NULL,
    "localDate" DATE NOT NULL,
    "userId" TEXT NOT NULL,
    "trendScore" DOUBLE PRECISION NOT NULL,
    "rawTrendScore" DOUBLE PRECISION NOT NULL,
    "confidence" DOUBLE PRECISION NOT NULL,
    "selfScore" DOUBLE PRECISION,
    "rollupScore" DOUBLE PRECISION,
    "rulesVersion" VARCHAR(30) NOT NULL,
    "observationCount" INTEGER NOT NULL,
    "computedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DailySnapshot_pkey" PRIMARY KEY ("fieldId", "localDate")
);

-- CreateTable
CREATE TABLE "FieldNote" (
    "id" UUID NOT NULL,
    "userId" TEXT NOT NULL,
    "fieldId" UUID,
    "localDate" DATE NOT NULL,
    "body" VARCHAR(2000) NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "FieldNote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApiUsageRecord" (
    "id" UUID NOT NULL,
    "userId" TEXT NOT NULL,
    "connectionId" UUID,
    "provider" "ProviderId" NOT NULL,
    "modelId" VARCHAR(200) NOT NULL,
    "operation" "UsageOperation" NOT NULL,
    "inputTokens" INTEGER,
    "outputTokens" INTEGER,
    "success" BOOLEAN NOT NULL,
    "errorClass" VARCHAR(60),
    "durationMs" INTEGER NOT NULL,
    "cost" DECIMAL(12,6),
    "costBasis" "CostBasis" NOT NULL,
    "currency" CHAR(3),
    "priceRecordId" UUID,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ApiUsageRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditEvent" (
    "id" UUID NOT NULL,
    "actorId" TEXT,
    "action" VARCHAR(80) NOT NULL,
    "entityType" VARCHAR(60) NOT NULL,
    "entityId" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AuditEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IdempotencyRecord" (
    "id" UUID NOT NULL,
    "userId" TEXT NOT NULL,
    "key" VARCHAR(64) NOT NULL,
    "requestHash" VARCHAR(64) NOT NULL,
    "statusCode" INTEGER NOT NULL,
    "responseJson" JSONB NOT NULL,
    "expiresAt" TIMESTAMPTZ(6) NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "IdempotencyRecord_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "Session_token_key" ON "Session"("token");

-- CreateIndex
CREATE INDEX "Session_userId_idx" ON "Session"("userId");

-- CreateIndex
CREATE INDEX "Account_userId_idx" ON "Account"("userId");

-- CreateIndex
CREATE INDEX "Verification_identifier_idx" ON "Verification"("identifier");

-- CreateIndex
CREATE UNIQUE INDEX "ProviderConnection_userId_label_key" ON "ProviderConnection"("userId", "label");

-- CreateIndex
CREATE UNIQUE INDEX "ModelCatalog_provider_modelId_key" ON "ModelCatalog"("provider", "modelId");

-- CreateIndex
CREATE UNIQUE INDEX "ModelPricingRecord_provider_modelId_effectiveFrom_key" ON "ModelPricingRecord"("provider", "modelId", "effectiveFrom");

-- CreateIndex
CREATE INDEX "Conversation_userId_updatedAt_idx" ON "Conversation"("userId", "updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Message_userId_clientMessageId_key" ON "Message"("userId", "clientMessageId");

-- CreateIndex
CREATE INDEX "Message_conversationId_createdAt_idx" ON "Message"("conversationId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "AiTurn_messageId_key" ON "AiTurn"("messageId");

-- CreateIndex
CREATE INDEX "AiTurn_userId_createdAt_idx" ON "AiTurn"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "MemoryItem_userId_category_idx" ON "MemoryItem"("userId", "category");

-- CreateIndex
CREATE INDEX "Field_userId_parentId_idx" ON "Field"("userId", "parentId");

-- CreateIndex
CREATE INDEX "FieldSettingsRevision_fieldId_changedAt_idx" ON "FieldSettingsRevision"("fieldId", "changedAt");

-- CreateIndex
CREATE UNIQUE INDEX "ActivityEvent_userId_fingerprint_key" ON "ActivityEvent"("userId", "fingerprint");

-- CreateIndex
CREATE INDEX "ActivityEvent_userId_localDate_idx" ON "ActivityEvent"("userId", "localDate");

-- CreateIndex
CREATE INDEX "ScoreEntry_userId_fieldId_localDate_idx" ON "ScoreEntry"("userId", "fieldId", "localDate");

-- CreateIndex
CREATE INDEX "ScoreEntry_activityEventId_idx" ON "ScoreEntry"("activityEventId");

-- CreateIndex
CREATE INDEX "DailySnapshot_userId_localDate_idx" ON "DailySnapshot"("userId", "localDate");

-- CreateIndex
CREATE INDEX "FieldNote_userId_localDate_idx" ON "FieldNote"("userId", "localDate");

-- CreateIndex
CREATE INDEX "ApiUsageRecord_userId_createdAt_idx" ON "ApiUsageRecord"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "AuditEvent_actorId_createdAt_idx" ON "AuditEvent"("actorId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "IdempotencyRecord_userId_key_key" ON "IdempotencyRecord"("userId", "key");

-- CreateIndex
CREATE INDEX "IdempotencyRecord_expiresAt_idx" ON "IdempotencyRecord"("expiresAt");

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Account" ADD CONSTRAINT "Account_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserProfile" ADD CONSTRAINT "UserProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserSettings" ADD CONSTRAINT "UserSettings_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProviderConnection" ADD CONSTRAINT "ProviderConnection_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Conversation" ADD CONSTRAINT "Conversation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiTurn" ADD CONSTRAINT "AiTurn_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "Message"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemoryItem" ADD CONSTRAINT "MemoryItem_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Field" ADD CONSTRAINT "Field_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Field" ADD CONSTRAINT "Field_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "Field"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FieldSettingsRevision" ADD CONSTRAINT "FieldSettingsRevision_fieldId_fkey" FOREIGN KEY ("fieldId") REFERENCES "Field"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityEvent" ADD CONSTRAINT "ActivityEvent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivityEvent" ADD CONSTRAINT "ActivityEvent_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "Message"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScoreEntry" ADD CONSTRAINT "ScoreEntry_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScoreEntry" ADD CONSTRAINT "ScoreEntry_fieldId_fkey" FOREIGN KEY ("fieldId") REFERENCES "Field"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScoreEntry" ADD CONSTRAINT "ScoreEntry_activityEventId_fkey" FOREIGN KEY ("activityEventId") REFERENCES "ActivityEvent"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScoreEntry" ADD CONSTRAINT "ScoreEntry_supersedesId_fkey" FOREIGN KEY ("supersedesId") REFERENCES "ScoreEntry"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DailySnapshot" ADD CONSTRAINT "DailySnapshot_fieldId_fkey" FOREIGN KEY ("fieldId") REFERENCES "Field"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FieldNote" ADD CONSTRAINT "FieldNote_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FieldNote" ADD CONSTRAINT "FieldNote_fieldId_fkey" FOREIGN KEY ("fieldId") REFERENCES "Field"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApiUsageRecord" ADD CONSTRAINT "ApiUsageRecord_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApiUsageRecord" ADD CONSTRAINT "ApiUsageRecord_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "ProviderConnection"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IdempotencyRecord" ADD CONSTRAINT "IdempotencyRecord_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
