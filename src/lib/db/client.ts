// Prisma 7 client with the PostgreSQL driver adapter. Lazy singleton (cached on globalThis for dev reloads).
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

const globalForPrisma = globalThis as unknown as { spiderChartPrisma?: PrismaClient };

function createClient(): PrismaClient {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is not set");
  return new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
}

export function getDb(): PrismaClient {
  globalForPrisma.spiderChartPrisma ??= createClient();
  return globalForPrisma.spiderChartPrisma;
}
