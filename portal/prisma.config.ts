import { defineConfig, env } from "prisma/config";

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
  datasource: { url: env("DATABASE_URL") },
});
