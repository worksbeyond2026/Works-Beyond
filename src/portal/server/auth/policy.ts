import "server-only";
import { AppError, forbidden } from "../errors";

/**
 * Who is acting. Resolved from the verified session on the server, never from request input.
 * A client actor always carries the one clientId its contact belongs to.
 */
export type Actor =
  | { role: "ADMIN"; userId: string; name: string; email: string }
  | { role: "CLIENT"; userId: string | null; name: string; email: string; clientId: string; contactId: string };

export type AdminActor = Extract<Actor, { role: "ADMIN" }>;
export type ClientActor = Extract<Actor, { role: "CLIENT" }>;

/**
 * A stable id for whoever is acting, for records that only need to match the same person again
 * (who uploaded a file). Clients acting by link have no account, so their contact stands in.
 */
export function principal(actor: Actor) {
  return actor.role === "CLIENT" ? actor.userId ?? `contact:${actor.contactId}` : actor.userId;
}

export function assertAdmin(actor: Actor | null): asserts actor is AdminActor {
  if (!actor) throw new AppError("UNAUTHENTICATED", "Please sign in.");
  if (actor.role !== "ADMIN") throw forbidden();
}
