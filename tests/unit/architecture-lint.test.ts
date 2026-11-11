// Proves the architecture rules in eslint.config.mjs actually fire (a silently disabled rule is worse than none).
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ESLint } from "eslint";

const eslint = new ESLint();

async function restrictedImports(code: string, filePath: string) {
  const [result] = await eslint.lintText(code, { filePath: join(process.cwd(), filePath) });
  return (result?.messages ?? []).filter((m) => m.ruleId === "no-restricted-imports");
}

describe("architecture lint rules (ARCHITECTURE.md 5.1)", () => {
  // Spawns ESLint three times with a fresh flat-config load each call; under load this can exceed the 30 s default.
  it("bans database and AI imports inside the pure scoring core", { timeout: 120_000 }, async () => {
    expect(await restrictedImports('import { getDb } from "@/lib/db/client";\nexport const a = getDb;\n', "src/lib/scoring/x.ts")).toHaveLength(1);
    expect(await restrictedImports('import { x } from "@/lib/ai/adapters/openrouter";\nexport const a = x;\n', "src/lib/scoring/x.ts")).toHaveLength(1);
    expect(await restrictedImports('import { NextResponse } from "next/server";\nexport const a = NextResponse;\n', "src/lib/scoring/x.ts")).toHaveLength(1);
  });

  it("allows pure imports inside the scoring core", async () => {
    expect(await restrictedImports('import { RULES_VERSION } from "./constants";\nexport const a = RULES_VERSION;\n', "src/lib/scoring/x.ts")).toHaveLength(0);
  });

  it("bans database imports in UI code", async () => {
    expect(await restrictedImports('import { getDb } from "@/lib/db/client";\nexport const a = getDb;\n', "src/components/ui/X.tsx")).toHaveLength(1);
  });

  it("allows database imports in services", async () => {
    expect(await restrictedImports('import { getDb } from "@/lib/db/client";\nexport const a = getDb;\n', "src/lib/services/x.ts")).toHaveLength(0);
  });
});
