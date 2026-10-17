// Email delivery behind an interface (decision D-15). Development writes JSON files to .local/outbox
// (git-ignored); tokens are never written to logs. A production transport must be added before release (risk R-03).
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { getEnv } from "@/lib/env";

export type EmailMessage = { to: string; subject: string; text: string };

export interface EmailTransport {
  send(message: EmailMessage): Promise<void>;
}

export const OUTBOX_DIR = join(process.cwd(), ".local", "outbox");

const outboxTransport: EmailTransport = {
  async send(message) {
    await mkdir(OUTBOX_DIR, { recursive: true });
    const name = `${Date.now()}-${crypto.randomUUID()}.json`;
    await writeFile(join(OUTBOX_DIR, name), JSON.stringify(message, null, 2), "utf8");
  },
};

const disabledTransport: EmailTransport = {
  async send() {
    throw new Error("No email transport is configured (EMAIL_TRANSPORT=none)");
  },
};

export function getEmailTransport(): EmailTransport {
  const env = getEnv();
  // The outbox is a development tool: refuse it in production so reset links are never silently dropped to disk.
  if (env.EMAIL_TRANSPORT === "outbox" && env.NODE_ENV !== "production") return outboxTransport;
  return disabledTransport;
}
