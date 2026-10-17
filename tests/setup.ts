import { config } from "dotenv";

// Same env files as Next.js and Prisma: .env.local first, then .env.
config({ path: [".env.local", ".env"], quiet: true });
