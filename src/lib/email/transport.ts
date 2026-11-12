// Email delivery behind an interface (decision D-15). Development writes JSON files to .local/outbox
// (git-ignored); tokens are never written to logs. Production uses a real SMTP transport (R-03 resolved
// in Phase 10, decision D-75); test coverage exercises a real SMTP handshake against a local server.
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import nodemailer from "nodemailer";
import { getEnv, type Env } from "@/lib/env";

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

export type SmtpConfig = { host: string; port: number; secure: boolean; user?: string; pass?: string; from: string };

/** Builds a real SMTP transport. Values never appear in errors or logs (only a fixed message). */
export function createSmtpTransport(config: SmtpConfig): EmailTransport {
  const transporter = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    ...(config.user !== undefined ? { auth: { user: config.user, pass: config.pass ?? "" } } : {}),
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });
  return {
    async send(message) {
      try {
        await transporter.sendMail({ from: config.from, to: message.to, subject: message.subject, text: message.text });
      } catch {
        // Never forward the provider's text: it can contain addresses or credentials.
        throw new Error("Email delivery failed");
      }
    },
  };
}

function smtpConfigFromEnv(env: Env): SmtpConfig | null {
  if (!env.SMTP_HOST) return null;
  return {
    host: env.SMTP_HOST,
    port: env.SMTP_PORT ?? 587,
    secure: env.SMTP_SECURE === "true",
    ...(env.SMTP_USER !== undefined ? { user: env.SMTP_USER } : {}),
    ...(env.SMTP_PASS !== undefined ? { pass: env.SMTP_PASS } : {}),
    from: env.EMAIL_FROM ?? "Spider Chart <no-reply@spider-chart.local>",
  };
}

export function getEmailTransport(): EmailTransport {
  const env = getEnv();
  if (env.EMAIL_TRANSPORT === "smtp") {
    const config = smtpConfigFromEnv(env);
    if (!config) throw new Error("EMAIL_TRANSPORT=smtp requires SMTP_HOST (and optionally SMTP_PORT/USER/PASS/SECURE/EMAIL_FROM)");
    return createSmtpTransport(config);
  }
  // The outbox is a development tool: refuse it in production so reset links are never silently dropped to disk.
  if (env.EMAIL_TRANSPORT === "outbox" && env.NODE_ENV !== "production") return outboxTransport;
  return disabledTransport;
}
