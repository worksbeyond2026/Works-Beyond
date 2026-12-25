import "server-only";

/**
 * Structured operational logs: one JSON line per event on stdout/stderr, which the host collects.
 * Separate from the audit log (business and security events, in the database). Values that look like
 * secrets, codes or tokens are redacted, and messages are cut short, so logs never carry private data.
 */
type Level = "info" | "warn" | "error";
const SECRET_KEY = /pass|secret|token|otp|code|key|authorization|cookie|signature/i;
const REDACT = [/\b[0-9]{6}\b/g, /\b(rzp|sk|pk)_(live|test)_[A-Za-z0-9]+/g, /Bearer\s+[A-Za-z0-9._-]+/g, /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g];

export function scrub(s: string) {
  let out = s.slice(0, 500);
  for (const r of REDACT) out = out.replace(r, "[redacted]");
  return out;
}

export function log(level: Level, event: string, fields: Record<string, unknown> = {}) {
  const safe: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fields)) {
    if (SECRET_KEY.test(k)) { safe[k] = "[redacted]"; continue; }
    safe[k] = typeof v === "string" ? scrub(v) : v instanceof Error ? scrub(`${v.name}: ${v.message}`) : typeof v === "bigint" ? v.toString() : v;
  }
  const line = JSON.stringify({ t: new Date().toISOString(), level, event, ...safe });
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}
