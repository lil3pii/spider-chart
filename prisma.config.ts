import { config } from "dotenv";
import { defineConfig } from "prisma/config";

// Next.js convention: local secrets live in .env.local. dotenv/config alone would only read .env.
config({ path: [".env.local", ".env"], quiet: true });

// A placeholder keeps `prisma generate` (postinstall) working before .env.local exists.
// migrate/seed against the placeholder fail fast because that database does not exist.
const url = process.env.DATABASE_URL ?? "postgresql://unset:unset@localhost:5432/unset";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations", seed: "tsx prisma/seed.ts" },
  datasource: { url },
});
