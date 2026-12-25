import { toActionError, type ActionResult } from "../errors";

/** Form state that echoes submitted values back, so a failed submit keeps what was typed (React 19 resets forms). */
export type Echo = Record<string, string | string[]>;
export type FormState = (ActionResult & { values?: Echo }) | null;

export function echo(f: FormData, multi: string[] = []): Echo {
  const out: Echo = {};
  for (const [k, v] of f.entries()) {
    if (typeof v !== "string" || k.startsWith("$")) continue;
    if (multi.includes(k)) out[k] = [...((out[k] as string[]) ?? []), v];
    else out[k] = v.slice(0, 12000);
  }
  return out;
}
export const fail = (e: unknown, f: FormData, multi: string[] = []): FormState => ({ ...toActionError(e), values: echo(f, multi) });
export const str = (f: FormData, k: string) => { const v = f.get(k); return typeof v === "string" ? v : undefined; };
