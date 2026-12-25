// Creates the first admin from ADMIN_EMAIL, ADMIN_NAME and ADMIN_INITIAL_PASSWORD.
// Refuses if any admin exists, so it can never overwrite or add accounts silently.
// After the first sign in, the admin must set up two factor and should change the password.
import { randomUUID } from "node:crypto";
import pg from "pg";
import { hashPassword } from "better-auth/crypto";

const { DATABASE_URL, ADMIN_EMAIL, ADMIN_NAME, ADMIN_INITIAL_PASSWORD } = process.env;
if (!DATABASE_URL || !ADMIN_EMAIL || !ADMIN_NAME || !ADMIN_INITIAL_PASSWORD) {
  console.error("Set DATABASE_URL, ADMIN_EMAIL, ADMIN_NAME and ADMIN_INITIAL_PASSWORD first.");
  process.exit(1);
}
if (ADMIN_INITIAL_PASSWORD.length < 12) {
  console.error("ADMIN_INITIAL_PASSWORD must be at least 12 characters.");
  process.exit(1);
}

const client = new pg.Client({ connectionString: DATABASE_URL });
await client.connect();
try {
  await client.query("BEGIN");
  const existing = await client.query("SELECT 1 FROM users WHERE role = 'ADMIN' LIMIT 1");
  if (existing.rowCount) {
    console.log("An admin already exists. Nothing changed.");
    await client.query("ROLLBACK");
    process.exit(0);
  }
  const id = randomUUID();
  const email = ADMIN_EMAIL.trim().toLowerCase();
  await client.query(
    `INSERT INTO users (id, name, email, email_verified, role, status, two_factor_enabled, created_at, updated_at)
     VALUES ($1, $2, $3, true, 'ADMIN', 'ACTIVE', false, now(), now())`,
    [id, ADMIN_NAME.trim(), email],
  );
  await client.query(
    `INSERT INTO accounts (id, account_id, provider_id, user_id, password, created_at, updated_at)
     VALUES ($1, $2, 'credential', $2, $3, now(), now())`,
    [randomUUID(), id, await hashPassword(ADMIN_INITIAL_PASSWORD)],
  );
  await client.query("COMMIT");
  console.log("Admin created. Sign in at /admin/sign-in and set up two factor.");
} catch (err) {
  await client.query("ROLLBACK").catch(() => {});
  console.error("Could not create the admin:", err instanceof Error ? err.message : err);
  process.exitCode = 1;
} finally {
  await client.end();
}
