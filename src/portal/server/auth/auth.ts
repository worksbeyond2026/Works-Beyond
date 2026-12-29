import "server-only";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { twoFactor } from "better-auth/plugins";
import { db } from "../db";
import { env, isProd } from "../env";
import { sendDirect } from "../email/send";
import { passwordResetEmail } from "../email/templates";

/** Sign-in paths that are allowed per role. Anything else that tries to create a session is refused. */
// "/change-password" is here because changing it with revokeOtherSessions issues the admin a fresh session.
const ADMIN_SIGN_IN = new Set(["/sign-in/email", "/two-factor/verify-totp", "/two-factor/verify-backup-code", "/reset-password", "/change-password"]);

export const auth = betterAuth({
  appName: "Works Beyond",
  baseURL: env.PORTAL_URL,
  secret: env.BETTER_AUTH_SECRET,
  trustedOrigins: [env.PORTAL_URL],
  database: prismaAdapter(db, { provider: "postgresql" }),

  user: {
    additionalFields: {
      // Never accepted from request input: only set by server code.
      role: { type: "string", required: false, defaultValue: "CLIENT", input: false },
      status: { type: "string", required: false, defaultValue: "INVITED", input: false },
    },
  },

  // Admin only. Public sign-up is disabled for every method.
  emailAndPassword: {
    enabled: true,
    disableSignUp: true,
    minPasswordLength: 12,
    maxPasswordLength: 128,
    revokeSessionsOnPasswordReset: true,
    resetPasswordTokenExpiresIn: 60 * 30,
    sendResetPassword: async ({ user, url }) => {
      const u = await db.user.findUnique({ where: { id: user.id }, select: { role: true, status: true } });
      if (u?.role !== "ADMIN" || u.status !== "ACTIVE") return; // silently ignore: no account enumeration
      const mail = passwordResetEmail({ name: user.name, url });
      await sendDirect({ to: user.email, ...mail });
    },
  },

  session: {
    expiresIn: 60 * 60 * 24 * 7, // 7 days
    updateAge: 60 * 60 * 24, // rolling refresh once a day
    freshAge: 60 * 15, // sensitive actions need a sign-in within the last 15 minutes
  },

  rateLimit: {
    enabled: true,
    storage: "database",
    window: 60,
    max: 60,
    customRules: {
      "/sign-in/email": { window: 300, max: 5 },
      "/two-factor/verify-totp": { window: 300, max: 5 },
      "/two-factor/verify-backup-code": { window: 300, max: 5 },
      "/request-password-reset": { window: 900, max: 3 },
    },
  },

  advanced: {
    useSecureCookies: isProd,
    cookiePrefix: "wbp",
    ipAddress: { ipAddressHeaders: ["x-wb-client-ip"] }, // settled by src/proxy.ts (see client-ip.ts)
    defaultCookieAttributes: { sameSite: "lax", httpOnly: true, secure: isProd },
  },

  databaseHooks: {
    session: {
      create: {
        // Central gate: only active admins, only with the admin sign-in steps. Clients have no accounts.
        before: async (session, ctx) => {
          const user = await db.user.findUnique({
            where: { id: session.userId },
            select: { role: true, status: true },
          });
          if (!user || user.status !== "ACTIVE" || user.role !== "ADMIN") return false;
          return ADMIN_SIGN_IN.has(ctx?.path ?? "") ? undefined : false;
        },
      },
    },
  },

  plugins: [
    twoFactor({
      issuer: "Works Beyond",
      backupCodeOptions: { amount: 10, length: 10 },
    }),
    nextCookies(), // must be last
  ],
});

export type Auth = typeof auth;
