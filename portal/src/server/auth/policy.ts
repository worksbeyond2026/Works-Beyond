import "server-only";
import { AppError, forbidden } from "../errors";

/**
 * Who is acting. Resolved from the verified session on the server, never from request input.
 * A client actor always carries the one clientId its contact belongs to.
 */
export type Actor =
  | { role: "ADMIN"; userId: string; name: string; email: string }
  | { role: "CLIENT"; userId: string; name: string; email: string; clientId: string; contactId: string };

export type AdminActor = Extract<Actor, { role: "ADMIN" }>;
export type ClientActor = Extract<Actor, { role: "CLIENT" }>;

export function assertAdmin(actor: Actor | null): asserts actor is AdminActor {
  if (!actor) throw new AppError("UNAUTHENTICATED", "Please sign in.");
  if (actor.role !== "ADMIN") throw forbidden();
}

/**
 * Deny by default: an admin may read any client; a client only their own.
 * Use for every record that belongs to a client (clientId column).
 */
export function assertCanAccessClient(actor: Actor | null, clientId: string) {
  if (!actor) throw new AppError("UNAUTHENTICATED", "Please sign in.");
  if (actor.role === "ADMIN") return;
  if (actor.role === "CLIENT" && actor.clientId === clientId) return;
  throw forbidden();
}

/**
 * Prisma `where` fragment that limits a query to what the actor may see.
 * Clients are always scoped to their own clientId; admins see everything.
 */
export function clientScope(actor: Actor): { clientId?: string } {
  return actor.role === "CLIENT" ? { clientId: actor.clientId } : {};
}
