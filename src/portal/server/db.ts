import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/portal/generated/prisma/client";
import { env, isProd } from "./env";

/** One client per server instance (reused across hot reloads in development). */
const globalForDb = globalThis as unknown as { __wbDb?: PrismaClient };

function create() {
  const adapter = new PrismaPg({ connectionString: env.DATABASE_URL, max: isProd ? 5 : 10 });
  return new PrismaClient({ adapter, log: isProd ? ["error"] : ["error", "warn"] });
}

export const db = globalForDb.__wbDb ?? create();
if (!isProd) globalForDb.__wbDb = db;

export type Db = typeof db;
/** The transaction client handed to callbacks of db.$transaction(async (tx) => ...). */
export type Tx = Parameters<Parameters<Db["$transaction"]>[0]>[0];
