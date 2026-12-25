import "server-only";
import { z } from "zod";
import { AppError } from "./errors";

/** Validates input with a Zod schema; failures become an AppError with one message per field. */
export function parse<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  const r = schema.safeParse(input);
  if (r.success) return r.data;
  const fields: Record<string, string> = {};
  for (const i of r.error.issues) {
    const k = i.path.join(".");
    if (!fields[k]) fields[k] = i.message;
  }
  throw new AppError("INVALID", "Please check the highlighted fields.", fields);
}

export const optionalText = (max: number) => z.string().trim().max(max).optional().transform((v) => (v ? v : undefined));

/** A yyyy-mm-dd date from a date input, as a UTC midnight Date. */
export const optionalDate = z
  .string()
  .trim()
  .optional()
  .transform((v, ctx) => {
    if (!v) return undefined;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(`${v}T00:00:00Z`))) {
      ctx.addIssue({ code: "custom", message: "Enter a valid date." });
      return z.NEVER;
    }
    return new Date(`${v}T00:00:00Z`);
  });

export const dateInput = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : "");
