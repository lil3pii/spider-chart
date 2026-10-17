#!/usr/bin/env node
// Appends prisma/sql/constraints.sql to the newest "*_init" migration created with --create-only.
// Idempotent (marker comment). Refuses to touch a migration that does not look like the init migration.
import { readFileSync, writeFileSync, readdirSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const migrationsDir = join(root, "prisma", "migrations");
const MARKER = "-- >>> spider-chart constraints (appended by scripts/append-constraints.mjs) >>>";

if (!existsSync(migrationsDir)) { console.error("No prisma/migrations directory. Run `npm run db:migrate:init` first."); process.exit(1); }
const inits = readdirSync(migrationsDir).filter((n) => /^\d+_init$/.test(n)).sort();
const latest = inits.at(-1);
if (!latest) { console.error("No *_init migration found. Run `npm run db:migrate:init` first."); process.exit(1); }

const file = join(migrationsDir, latest, "migration.sql");
const current = readFileSync(file, "utf8");
if (current.includes(MARKER)) { console.log(`${latest}: constraints already present`); process.exit(0); }
if (!/CREATE TABLE "Field"/.test(current)) { console.error(`${latest}/migration.sql does not create the Field table; refusing to append.`); process.exit(1); }

const extra = readFileSync(join(root, "prisma", "sql", "constraints.sql"), "utf8");
writeFileSync(file, `${current.trimEnd()}\n\n${MARKER}\n${extra}`);
console.log(`${latest}: constraints appended. Now run: npm run db:migrate`);
