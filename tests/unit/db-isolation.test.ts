// Decision D-79: the database isolation guard. Pure logic tests — no database access, no writes.
import { describe, expect, it } from "vitest";
import { assertIntegrationDatabase, integrationDatabaseUrl, INTEGRATION_DB_NAME } from "../integration/db-isolation";

describe("integration test database isolation (D-79)", () => {
  it("derives the dedicated database name on localhost, preserving port and query", () => {
    const resolved = integrationDatabaseUrl("postgresql://canary_user:canary_pass@localhost:5432/spider_chart_itest?connection_limit=5");
    expect(resolved.endsWith(`/${INTEGRATION_DB_NAME}?connection_limit=5`)).toBe(true);
    expect(resolved.includes("localhost:5432")).toBe(true);
    expect(resolved.includes("/spider_chart_itest?")).toBe(false);
  });
  it("accepts 127.0.0.1 and ::1 as local hosts", () => {
    expect(integrationDatabaseUrl("postgresql://u:p@127.0.0.1:5432/dev").endsWith(`/${INTEGRATION_DB_NAME}`)).toBe(true);
    expect(integrationDatabaseUrl("postgresql://u:p@[::1]:5432/dev").endsWith(`/${INTEGRATION_DB_NAME}`)).toBe(true);
  });
  it("refuses a non-local database host before anything can run", () => {
    expect(() => integrationDatabaseUrl("postgresql://u:p@db.example.com:5432/prod")).toThrow(/refuse database host "db\.example\.com"/);
  });
  it("refuses a missing or malformed URL", () => {
    expect(() => integrationDatabaseUrl(undefined)).toThrow(/DATABASE_URL is not set/);
    expect(() => integrationDatabaseUrl("not a url at all")).toThrow(/not a valid URL/);
    expect(() => integrationDatabaseUrl("mysql://u:p@localhost:3306/dev")).toThrow(/postgresql:\/\/ URL/);
  });
  it("the final guard accepts only the dedicated database name", () => {
    expect(() => assertIntegrationDatabase(`postgresql://u:p@localhost:5432/${INTEGRATION_DB_NAME}`)).not.toThrow();
    expect(() => assertIntegrationDatabase("postgresql://u:p@localhost:5432/spider_chart")).toThrow(/spider_chart"/);
    expect(() => assertIntegrationDatabase("postgresql://u:p@localhost:5432/spider_chart_itest")).toThrow(/spider_chart_itest"/);
    expect(() => assertIntegrationDatabase("postgresql://u:p@localhost:5432/spider_chart_restore")).toThrow(/spider_chart_restore"/);
  });

  it("the plain-Node mirror used by the tooling scripts behaves identically to this module (drift guard)", async () => {
    const js = await import("../../scripts/lib/integration-db.mjs");
    expect(js.INTEGRATION_DB_NAME).toBe(INTEGRATION_DB_NAME);
    const cases = [
      "postgresql://u:p@localhost:5432/dev?connection_limit=5",
      "postgresql://u:p@127.0.0.1:5432/dev",
      "postgresql://u:p@[::1]:5432/dev",
    ];
    for (const url of cases) {
      expect(js.integrationDatabaseUrl(url)).toBe(integrationDatabaseUrl(url));
      expect(() => js.assertIntegrationDatabase(js.integrationDatabaseUrl(url))).not.toThrow();
    }
    for (const url of [undefined, "not a url", "postgresql://u:p@db.example.com:5432/prod", "mysql://u:p@localhost/dev"]) {
      let jsError = "";
      let tsError = "";
      try { js.integrationDatabaseUrl(url); } catch (e) { jsError = e instanceof Error ? e.message : String(e); }
      try { integrationDatabaseUrl(url); } catch (e) { tsError = e instanceof Error ? e.message : String(e); }
      expect(jsError).toBe(tsError);
      expect(jsError).not.toBe("");
    }
  });
});
