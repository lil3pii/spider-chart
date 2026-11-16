// Detects drift between prisma/schema.prisma and the committed migrations without needing a database.
// It does not replace `npx prisma migrate dev` ("already in sync"), but it catches the mistakes that broke us before:
// a missing migrations folder, missing constraints, and schema changes that were never migrated.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const migrationsDir = join(root, "prisma", "migrations");
const schema = readFileSync(join(root, "prisma", "schema.prisma"), "utf8").replace(/\/\/.*/g, "");

const folders = readdirSync(migrationsDir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort();
const sqlOf = (folder: string) => readFileSync(join(migrationsDir, folder, "migration.sql"), "utf8");
const allSql = folders.map(sqlOf).join("\n");

type ModelInfo = { columns: { name: string; optional: boolean }[]; attrs: string[] };

function parseModels(): Map<string, ModelInfo> {
  const models = new Map<string, ModelInfo>();
  const names = [...schema.matchAll(/^model\s+(\w+)\s*\{/gm)].map((m) => m[1] as string);
  for (const m of schema.matchAll(/^model\s+(\w+)\s*\{([\s\S]*?)^\}/gm)) {
    const info: ModelInfo = { columns: [], attrs: [] };
    for (const raw of (m[2] as string).split("\n")) {
      const line = raw.trim();
      if (!line) continue;
      if (line.startsWith("@@")) { info.attrs.push(line); continue; }
      const [name, type] = line.split(/\s+/) as [string, string];
      const base = type.replace("?", "").replace("[]", "");
      if (type.endsWith("[]") || names.includes(base)) continue; // relation field: no column
      info.columns.push({ name, optional: type.endsWith("?") });
    }
    models.set(m[1] as string, info);
  }
  return models;
}

describe("migration history", () => {
  it("is committed, ordered, and locked to PostgreSQL", () => {
    expect(folders.length).toBeGreaterThanOrEqual(2);
    for (const folder of folders) expect(/^\d{14}_[a-z0-9_]+$/.test(folder)).toBe(true);
    expect(folders[0]?.endsWith("_baseline")).toBe(true);
    expect(readFileSync(join(migrationsDir, "migration_lock.toml"), "utf8")).toContain('provider = "postgresql"');
  });

  it("creates every enum of the schema with the same values", () => {
    for (const m of schema.matchAll(/^enum\s+(\w+)\s*\{([\s\S]*?)^\}/gm)) {
      const schemaValues = (m[2] as string).split("\n").map((v) => v.trim()).filter(Boolean);
      const created = new RegExp(`CREATE TYPE "${m[1]}" AS ENUM \\(([^)]*)\\)`).exec(allSql);
      expect(created, `enum ${m[1]} is not created by any migration`).not.toBeNull();
      const values = (created?.[1] ?? "").split(",").map((v) => v.trim().replaceAll("'", ""));
      // Later additive migrations may extend enums with ALTER TYPE ADD VALUE (D-82/D-83).
      for (const alter of allSql.matchAll(new RegExp(`ALTER TYPE "${m[1]}" ADD VALUE '([^']+)'`, "g"))) {
        values.push(alter[1] as string);
      }
      expect(values).toEqual(schemaValues);
    }
  });

  it("creates every model with every column and the right nullability", () => {
    for (const [name, info] of parseModels()) {
      const table = new RegExp(`CREATE TABLE "${name}" \\(([\\s\\S]*?)\\n\\);`).exec(allSql);
      expect(table, `table ${name} is not created by any migration`).not.toBeNull();
      const body = table?.[1] ?? "";
      for (const column of info.columns) {
        // A column may be created by the baseline or added by a later ALTER TABLE migration —
        // what matters is that the committed migrations reproduce the full schema.
        const alterRe = new RegExp(`^ALTER TABLE "${name}" ADD COLUMN\\s+"${column.name}" `);
        const line = body.split("\n").find((l) => l.trim().startsWith(`"${column.name}" `))
          ?? allSql.split("\n").find((l) => alterRe.test(l));
        expect(line, `column ${name}.${column.name} is missing from the migrations`).toBeDefined();
        expect(/ NOT NULL/.test(line ?? ""), `nullability of ${name}.${column.name}`).toBe(!column.optional);
      }
    }
  });

  it("creates every declared index and unique constraint", () => {
    for (const [name, info] of parseModels()) {
      for (const attr of info.attrs) {
        const kind = /^@@(\w+)/.exec(attr)?.[1];
        if (kind !== "index" && kind !== "unique") continue;
        const fields = /\[(.*?)\]/.exec(attr)?.[1]?.split(",").map((f) => f.trim()) ?? [];
        const indexName = `${name}_${fields.join("_")}_${kind === "index" ? "idx" : "key"}`;
        expect(allSql.includes(`"${indexName}"`), `index ${indexName} is missing from the migrations`).toBe(true);
      }
    }
  });

  it("installs the database rules Prisma cannot express, on columns that exist", () => {
    const constraints = folders.find((f) => f.endsWith("_db_constraints"));
    expect(constraints).toBeDefined();
    const sql = sqlOf(constraints as string);
    expect(folders.indexOf(constraints as string)).toBeGreaterThan(0); // after the baseline
    const models = parseModels();
    for (const statement of sql.split(";").map((s) => s.trim()).filter((s) => /^(ALTER TABLE|CREATE UNIQUE INDEX)/m.test(s))) {
      const table = /(?:ALTER TABLE|ON) "(\w+)"/.exec(statement)?.[1] as string;
      const info = models.get(table);
      expect(info, `constraint refers to unknown table ${table}`).toBeDefined();
      const known = new Set((info?.columns ?? []).map((c) => c.name));
      for (const quoted of statement.matchAll(/"(\w+)"/g)) {
        const id = quoted[1] as string;
        if (id === table || /_(range|format|buckets|key|window|no_self_parent|iff_ratio|active_key|live_key|default_key)$|^(Field|ScoreEntry|DailySnapshot|ProviderConnection|ModelPricingRecord)_/.test(id)) continue;
        expect(known.has(id), `${table}: unknown column ${id}`).toBe(true);
      }
    }
    // The rules the integration tests and the application rely on.
    for (const name of ["Field_difficulty_range", "Field_color_format", "Field_userId_parent_name_active_key", "ScoreEntry_partial_iff_ratio", "ScoreEntry_activity_field_live_key", "ProviderConnection_userId_default_key"]) {
      expect(sql.includes(`"${name}"`), `${name} is missing`).toBe(true);
    }
  });
});
