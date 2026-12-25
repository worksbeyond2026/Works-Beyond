import { defineConfig } from "prisma/config";

// Prisma 7 does not read .env by itself. Load it with Node's built-in loader when present
// (in production the variables come from the host, and there is no .env file).
try {
  process.loadEnvFile(process.env.PRISMA_ENV_FILE ?? ".env");
} catch {
  /* no env file: rely on the process environment */
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  // `prisma generate` (run on every install, including the website's builds) needs no database, so a missing
  // DATABASE_URL must not fail it. Commands that do use the database (migrate, studio) fail clearly with this.
  datasource: { url: process.env.DATABASE_URL || "postgresql://DATABASE_URL-is-not-set/none" },
});
