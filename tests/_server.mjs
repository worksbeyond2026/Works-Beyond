/**
 * Test harness: runs the real production build (`next start`) on a free port.
 *
 * Email delivery is switched OFF for every test server: all mail-provider variables are passed as
 * empty strings, and Next never lets .env.local override a variable that is already set (even to "").
 * `assertNoMail()` re-checks that guarantee before any test sends a valid enquiry, so the test
 * suite can never email a real inbox. Enquiries go to a local webhook capture server instead.
 *
 * Requires `npm run build` first.
 */
import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { createServer as createNetServer } from "node:net";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const NEXT_BIN = path.join(root, "node_modules", "next", "dist", "bin", "next");

export const NO_MAIL_ENV = {
  SMTP_HOST: "",
  SMTP_PORT: "",
  SMTP_USER: "",
  SMTP_PASS: "",
  BREVO_API_KEY: "",
  RESEND_API_KEY: "",
  SUPPORT_NOTIFICATION_EMAIL: "",
  ENQUIRY_TO_EMAIL: "",
};

/** Fails loudly if this platform would drop empty env values (then .env.local could re-enable mail). */
export function assertNoMail() {
  const probe = spawnSync(process.execPath, ["-e", "process.stdout.write(JSON.stringify(Object.fromEntries(Object.keys(JSON.parse(process.argv[1])).map(k=>[k,process.env[k]]))))", JSON.stringify(NO_MAIL_ENV)], {
    env: { ...process.env, ...NO_MAIL_ENV },
  });
  const seen = JSON.parse(probe.stdout.toString() || "{}");
  for (const k of Object.keys(NO_MAIL_ENV)) {
    if (seen[k] !== "") throw new Error(`Refusing to run: ${k} would not be blanked in the test server, so real email could be sent.`);
  }
}

export function freePort() {
  return new Promise((resolve, reject) => {
    const s = createNetServer();
    s.unref();
    s.on("error", reject);
    s.listen(0, "127.0.0.1", () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });
}

/** Local stand-in for ENQUIRY_WEBHOOK_URL: records every POST; answers 500 when told to fail. */
export async function startWebhook() {
  const received = [];
  let failNext = false;
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      try {
        received.push(JSON.parse(body));
      } catch {
        received.push({ unparsable: body });
      }
      if (failNext) {
        failNext = false;
        res.writeHead(500).end("boom");
      } else res.writeHead(200).end("ok");
    });
  });
  const port = await freePort();
  await new Promise((r) => server.listen(port, "127.0.0.1", r));
  return {
    url: `http://127.0.0.1:${port}/hook`,
    received,
    failOnce: () => (failNext = true),
    close: () => new Promise((r) => server.close(r)),
  };
}

export async function startApp(extraEnv = {}) {
  if (!existsSync(path.join(root, ".next", "BUILD_ID"))) throw new Error("No production build found — run `npm run build` first.");
  assertNoMail();
  const port = await freePort();
  const child = spawn(process.execPath, [NEXT_BIN, "start", "-p", String(port), "-H", "127.0.0.1"], {
    cwd: root,
    env: { ...process.env, NODE_ENV: "production", ...NO_MAIL_ENV, ...extraEnv },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let log = "";
  child.stdout.on("data", (d) => (log += d));
  child.stderr.on("data", (d) => (log += d));
  const base = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 60_000;
  for (;;) {
    if (child.exitCode !== null) throw new Error(`next start exited early:\n${log}`);
    try {
      const r = await fetch(base + "/robots.txt");
      if (r.ok) break;
    } catch {}
    if (Date.now() > deadline) throw new Error(`next start did not become ready:\n${log}`);
    await new Promise((r) => setTimeout(r, 300));
  }
  return {
    base,
    log: () => log,
    stop: () =>
      new Promise((resolve) => {
        if (child.exitCode !== null) return resolve();
        child.once("exit", () => resolve());
        if (process.platform === "win32") spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"]);
        else child.kill("SIGTERM");
      }),
  };
}

let ipCounter = 0;
/** A distinct client address per call, so the per-IP rate limiter doesn't couple unrelated tests. */
export const freshIp = () => `203.0.113.${(++ipCounter % 250) + 1}`;
