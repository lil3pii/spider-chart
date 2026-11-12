// R-03 / D-75: proves the production SMTP transport against a REAL SMTP server on localhost.
// The test starts smtp-server (the same protocol a production relay speaks), performs the full
// handshake with AUTH, and asserts the delivered message (recipient, subject, body).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SMTPServer } from "smtp-server";
import { createSmtpTransport } from "@/lib/email/transport";

const PORT = 25261;

type Delivered = { from: string; to: string[]; raw: string };
const delivered: Delivered[] = [];
let server: SMTPServer;

beforeAll(async () => {
  server = new SMTPServer({
    authOptional: false,
    disabledCommands: ["STARTTLS"],
    onAuth(auth, _session, callback) {
      if (auth.username === "spider" && auth.password === "smtp-test-pass") callback(null, { user: auth.username });
      else callback(new Error("invalid credentials"));
    },
    onData(stream, session, callback) {
      let raw = "";
      stream.on("data", (chunk) => { raw += chunk.toString(); });
      stream.on("end", () => {
        delivered.push({ from: session.envelope.mailFrom ? session.envelope.mailFrom.address : "", to: session.envelope.rcptTo.map((r) => r.address), raw });
        callback();
      });
    },
  });
  await new Promise<void>((resolve, reject) => {
    server.listen(PORT, "127.0.0.1", () => resolve());
    server.on("error", reject);
  });
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

describe("SMTP email transport (production path)", () => {
  it("delivers a message over a real SMTP handshake with AUTH", async () => {
    const transport = createSmtpTransport({ host: "127.0.0.1", port: PORT, secure: false, user: "spider", pass: "smtp-test-pass", from: "Spider Chart <no-reply@spider-chart.test>" });
    await transport.send({ to: "owner@example.test", subject: "Reset your Spider Chart password", text: "Use this link to choose a new password.\n\nThe link expires in 30 minutes." });
    expect(delivered).toHaveLength(1);
    const message = delivered[0]!;
    expect(message.to).toEqual(["owner@example.test"]);
    expect(message.raw).toContain("Subject: Reset your Spider Chart password");
    expect(message.raw).toContain("no-reply@spider-chart.test");
    expect(message.raw).toContain("Use this link to choose a new password.");
  });

  it("rejects bad credentials without leaking them in the error", async () => {
    const transport = createSmtpTransport({ host: "127.0.0.1", port: PORT, secure: false, user: "spider", pass: "wrong-pass", from: "Spider Chart <no-reply@spider-chart.test>" });
    const failure = await transport.send({ to: "owner@example.test", subject: "x", text: "y" }).then(() => null).catch((error: Error) => error);
    expect(failure).not.toBeNull();
    expect(failure?.message).toBe("Email delivery failed");
    expect(failure?.message).not.toContain("wrong-pass");
    expect(delivered).toHaveLength(1); // the failed attempt delivered nothing new
  });
});
