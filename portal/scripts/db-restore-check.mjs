// Proves a backup can be restored: restores it into a NEW scratch database on the same server,
// compares row counts of the business records with the source, then drops the scratch copy.
// It never writes to the source database. Usage: npm run db:restore-check -- backups/<file>.dump
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import pg from "pg";
import { pgEnv } from "./pg-env.mjs";

const file = process.argv[2];
if (!file || !existsSync(file)) { console.error("Give the path of a .dump file made by npm run db:backup."); process.exit(1); }
const { env, database } = pgEnv(process.env.DATABASE_URL);
const scratch = `restore_check_${Date.now()}`;
const TABLES = ["clients", "client_contacts", "projects", "documents", "document_versions", "signature_requests", "signature_records", "invoices", "payments", "receipts", "credit_notes", "stored_files", "file_blobs", "audit_logs", "onboarding_forms"];

const admin = new pg.Client({ connectionString: process.env.DATABASE_URL });
await admin.connect();
await admin.query(`CREATE DATABASE "${scratch}"`);
try {
  const r = spawnSync("pg_restore", ["--no-owner", "--no-privileges", "--exit-on-error", "--dbname", scratch, file], { env: { ...process.env, ...env, PGDATABASE: scratch }, stdio: ["ignore", "inherit", "inherit"] });
  if (r.status !== 0) throw new Error("pg_restore failed");
  const url = new URL(process.env.DATABASE_URL); url.pathname = `/${scratch}`;
  const copy = new pg.Client({ connectionString: url.toString() });
  await copy.connect();
  let ok = true;
  for (const t of TABLES) {
    const [a, b] = await Promise.all([admin.query(`SELECT count(*)::int AS n FROM "${t}"`), copy.query(`SELECT count(*)::int AS n FROM "${t}"`)]);
    const same = a.rows[0].n === b.rows[0].n;
    if (!same) ok = false;
    console.log(`${same ? "ok  " : "DIFF"} ${t.padEnd(20)} source ${a.rows[0].n}, restored ${b.rows[0].n}`);
  }
  // The audit trigger must come back too, or the restored log could be edited.
  const trig = await copy.query("SELECT count(*)::int AS n FROM pg_trigger WHERE tgname = 'audit_logs_no_update'");
  if (trig.rows[0].n !== 1) { ok = false; console.log("DIFF audit log protection trigger missing"); }
  await copy.end();
  console.log(ok ? `Restore check passed for ${database}. Counts differ only if the source changed after the backup.` : "Restore check found differences. If nobody used the portal since the backup, investigate before relying on it.");
  process.exitCode = ok ? 0 : 2;
} finally {
  await admin.query(`DROP DATABASE IF EXISTS "${scratch}" WITH (FORCE)`);
  await admin.end();
}
