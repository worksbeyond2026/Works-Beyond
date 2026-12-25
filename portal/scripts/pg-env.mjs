// Turns a postgres:// URL into PG* environment variables for the PostgreSQL command line tools.
export function pgEnv(url) {
  if (!url) { console.error("DATABASE_URL is not set."); process.exit(1); }
  const u = new URL(url);
  const database = decodeURIComponent(u.pathname.slice(1));
  const env = { PGHOST: u.hostname, PGPORT: u.port || "5432", PGUSER: decodeURIComponent(u.username), PGDATABASE: database };
  if (u.password) env.PGPASSWORD = decodeURIComponent(u.password);
  const ssl = u.searchParams.get("sslmode");
  if (ssl) env.PGSSLMODE = ssl;
  return { env, database };
}
