import { config } from "dotenv";

// Same env files as Next.js and Prisma: .env.local first, then .env.
config({ path: [".env.local", ".env"], quiet: true });

// Test-only master key (a fixed, publicly known value). Real keys come from .env.local and are never used in tests unless set there.
process.env.APP_ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString("base64");
