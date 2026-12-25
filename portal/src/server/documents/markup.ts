/**
 * Document markup: a small, safe Markdown subset with {{variables}}.
 *
 *   # Title            ## Section            ### Subsection
 *   Paragraph text, with **bold**.
 *   - bullet item
 *   | table | row |    (the second row of --- marks the header)
 *   [[page-break]]
 *
 * Raw HTML is never accepted: every character of text is escaped, so template authors and
 * client data cannot inject markup or scripts into previews or PDFs.
 */

export type VarValue = string | string[] | { rows: string[][]; head: string[] } | null | undefined;
export type Vars = Record<string, VarValue>;

const VAR = /\{\{\s*([a-zA-Z][\w.]*)\s*\}\}/g;

const oneLine = (s: string) => s.replace(/\s*\n\s*/g, " ").trim();
const cell = (s: string) => oneLine(s).replace(/\|/g, "/");

/**
 * Fills in variables. A variable alone on its line may expand to a list or a table;
 * inside a sentence it becomes plain text. Returns the resolved text and the names left empty.
 */
export function resolveVariables(body: string, vars: Vars) {
  const missing = new Set<string>();
  const lines = body.replace(/\r\n?/g, "\n").split("\n");
  const out: string[] = [];
  for (const line of lines) {
    const alone = line.trim().match(/^\{\{\s*([a-zA-Z][\w.]*)\s*\}\}$/);
    if (alone) {
      const v = vars[alone[1]!];
      if (v === undefined || v === null || (Array.isArray(v) && !v.length) || v === "" || (typeof v === "object" && !Array.isArray(v) && !v.rows.length)) {
        missing.add(alone[1]!);
        out.push("Not recorded.");
      } else if (Array.isArray(v)) {
        out.push(...v.map((x) => `- ${oneLine(x)}`));
      } else if (typeof v === "object") {
        out.push(`| ${v.head.map(cell).join(" | ")} |`, `| ${v.head.map(() => "---").join(" | ")} |`, ...v.rows.map((r) => `| ${r.map(cell).join(" | ")} |`));
      } else {
        out.push(...v.trim().split(/\n{2,}/).map((p) => oneLine(p)).join("\n\n").split("\n"));
      }
      continue;
    }
    out.push(
      line.replace(VAR, (_, name: string) => {
        const v = vars[name];
        if (v === undefined || v === null || v === "" || (Array.isArray(v) && !v.length)) {
          missing.add(name);
          return "Not recorded";
        }
        if (Array.isArray(v)) return v.map(oneLine).join(", ");
        if (typeof v === "object") return v.rows.map((r) => r.join(" ")).join("; ");
        return line.trim().startsWith("|") ? cell(v) : oneLine(v);
      }),
    );
  }
  return { text: out.join("\n"), missing: [...missing] };
}

export const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** Inline formatting after escaping: only **bold** is supported. */
const inline = (s: string) => escapeHtml(s).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");

/** Renders resolved markup to safe HTML. */
export function renderMarkup(text: string): string {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const html: string[] = [];
  let para: string[] = [];
  let list: string[] = [];
  let table: string[][] = [];

  const flush = () => {
    if (para.length) html.push(`<p>${para.map(inline).join(" ")}</p>`);
    if (list.length) html.push(`<ul>${list.map((i) => `<li>${inline(i)}</li>`).join("")}</ul>`);
    if (table.length) {
      const isSep = (r: string[]) => r.every((c) => /^:?-{3,}:?$/.test(c.trim()));
      const head = table.length > 1 && isSep(table[1]!) ? table[0]! : null;
      const body = head ? table.slice(2) : table;
      html.push(
        `<table>${head ? `<thead><tr>${head.map((c) => `<th>${inline(c.trim())}</th>`).join("")}</tr></thead>` : ""}<tbody>${body
          .map((r) => `<tr>${r.map((c) => `<td>${inline(c.trim())}</td>`).join("")}</tr>`)
          .join("")}</tbody></table>`,
      );
    }
    para = [];
    list = [];
    table = [];
  };

  for (const raw of lines) {
    const line = raw.trimEnd();
    const t = line.trim();
    if (!t) { flush(); continue; }
    if (t === "[[page-break]]") { flush(); html.push('<div class="page-break"></div>'); continue; }
    const h = t.match(/^(#{1,3})\s+(.+)$/);
    if (h) { flush(); const n = h[1]!.length; html.push(`<h${n}>${inline(h[2]!)}</h${n}>`); continue; }
    if (t.startsWith("|") && t.endsWith("|")) {
      if (para.length || list.length) flush();
      table.push(t.slice(1, -1).split("|"));
      continue;
    }
    const li = t.match(/^[-*]\s+(.+)$/);
    if (li) {
      if (para.length || table.length) flush();
      list.push(li[1]!);
      continue;
    }
    if (list.length || table.length) flush();
    para.push(t);
  }
  flush();
  return html.join("\n");
}

/** Variable names used in a template body, for the editor's checklist. */
export const variablesIn = (body: string) => [...new Set([...body.matchAll(VAR)].map((m) => m[1]!))];
