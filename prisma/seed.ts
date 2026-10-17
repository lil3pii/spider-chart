// Development seed: creates ONE login user from environment variables. No demo score data (Master Prompt 0.8).
// Usage: set SEED_USER_EMAIL and SEED_USER_PASSWORD (12+ chars) in .env.local, then `npm run db:seed`.
import { config } from "dotenv";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { hashPassword } from "../src/lib/auth/password";

config({ path: [".env.local", ".env"], quiet: true });

async function main() {
  const email = process.env.SEED_USER_EMAIL;
  const password = process.env.SEED_USER_PASSWORD;
  const connectionString = process.env.DATABASE_URL;
  if (!email || !password || !connectionString) throw new Error("Set DATABASE_URL, SEED_USER_EMAIL and SEED_USER_PASSWORD");
  if (password.length < 12) throw new Error("SEED_USER_PASSWORD must be at least 12 characters");

  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
  try {
    const existing = await db.user.findUnique({ where: { email } });
    if (existing) {
      console.log("Seed user already exists; nothing to do.");
      return;
    }
    const id = crypto.randomUUID();
    await db.user.create({
      data: {
        id,
        name: "Seed User",
        email,
        emailVerified: true,
        accounts: { create: { id: crypto.randomUUID(), accountId: id, providerId: "credential", password: await hashPassword(password) } },
        profile: { create: { displayName: "Seed User", preferredLanguage: "fa" } },
        settings: { create: {} },
      },
    });
    console.log("Seed user created.");
  } finally {
    await db.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Seed failed");
  process.exit(1);
});
