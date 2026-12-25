// Backs up the portal database to backups/<name>-<timestamp>.dump (pg_dump custom format, compressed).
// Usage: npm run db:backup            (uses DATABASE_URL from .env)
//        node --env-file=.env.production.local scripts/db-backup.mjs   (another copy, never committed)
// Credentials go to pg_dump through PG* environment variables, never the command line.
import { spawnSync } from "node:child_process";
import { mkdirSync, statSync } from "node:fs";
import { pgEnv } from "./pg-env.mjs";

const { env, database } = pgEnv(process.env.DATABASE_URL);
mkdirSync("backups", { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
const file = `backups/${database}-${stamp}.dump`;
const r = spawnSync("pg_dump", ["--format=custom", "--no-owner", "--no-privileges", "--file", file], { env: { ...process.env, ...env }, stdio: ["ignore", "inherit", "inherit"] });
if (r.status !== 0) { console.error("Backup failed."); process.exit(1); }
console.log(`Backup written: ${file} (${Math.round(statSync(file).size / 1024)} KB). Store a copy somewhere other than this computer.`);
