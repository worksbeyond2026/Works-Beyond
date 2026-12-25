import "server-only";
import { headers } from "next/headers";
import type { Prisma } from "@/generated/prisma/client";
import { db, type Tx } from "./db";
import type { Actor } from "./auth/policy";

export type AuditInput = {
  action: string;
  entityType?: string;
  entityId?: string;
  clientId?: string | null;
  details?: Prisma.InputJsonValue;
};

/** Request context for audit rows. Safe outside a request (scripts, jobs): returns nulls. */
export async function requestMeta() {
  try {
    const h = await headers();
    const ip = (h.get("x-forwarded-for") ?? "").split(",")[0]?.trim() || h.get("x-real-ip") || null;
    return { ip, userAgent: h.get("user-agent")?.slice(0, 300) ?? null, requestId: h.get("x-request-id") };
  } catch {
    return { ip: null, userAgent: null, requestId: null };
  }
}

/** Appends to the immutable audit log. Pass `tx` to record it atomically with the change. */
export async function audit(actor: Actor | null, input: AuditInput, tx?: Tx) {
  const meta = await requestMeta();
  await (tx ?? db).auditLog.create({
    data: {
      actorId: actor?.userId ?? null,
      actorRole: actor?.role ?? "SYSTEM",
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      clientId: input.clientId ?? null,
      details: input.details,
      ...meta,
    },
  });
}
