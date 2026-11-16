-- Additive provider ecosystem expansion (D-82/D-83): new OpenAI-compatible provider families, a
-- custom-provider type with a per-connection base URL, and distinguished failure classes for
-- permission/privacy restrictions and insufficient credits. No data is changed or removed.
ALTER TYPE "ProviderId" ADD VALUE 'deepseek';
ALTER TYPE "ProviderId" ADD VALUE 'mistral';
ALTER TYPE "ProviderId" ADD VALUE 'xai';
ALTER TYPE "ProviderId" ADD VALUE 'groq';
ALTER TYPE "ProviderId" ADD VALUE 'together';
ALTER TYPE "ProviderId" ADD VALUE 'fireworks';
ALTER TYPE "ProviderId" ADD VALUE 'cerebras';
ALTER TYPE "ProviderId" ADD VALUE 'perplexity';
ALTER TYPE "ProviderId" ADD VALUE 'custom';
ALTER TYPE "ProviderErrorCode" ADD VALUE 'permission_denied';
ALTER TYPE "ProviderErrorCode" ADD VALUE 'insufficient_credits';
ALTER TABLE "ProviderConnection" ADD COLUMN "baseUrl" TEXT;
