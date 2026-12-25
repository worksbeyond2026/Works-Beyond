import "server-only";
import { crc32, deflateRawSync } from "node:zlib";

/**
 * A small Excel (.xlsx) writer with no dependencies. ExcelJS was considered, but its current release pulls
 * in packages with open security advisories, and this app only needs to write simple tables.
 *
 * Produces real typed cells (numbers, dates, rupee amounts), a bold frozen header row, filters and column
 * widths. Text that a spreadsheet could treat as a formula (= + - @, tab, carriage return) is prefixed with
 * an apostrophe, so exported client text can never run as a formula, even if re-saved as another format.
 */

export type ColumnType = "text" | "date" | "datetime" | "money" | "number" | "integer";
export type Column = { header: string; key: string; type?: ColumnType; width?: number };
export type Sheet = { name: string; columns: Column[]; rows: Record<string, unknown>[] };

const STYLE: Record<ColumnType | "header", number> = { text: 6, header: 1, date: 2, money: 3, datetime: 4, number: 5, integer: 7 };
const MAX_ROWS = 100_000;

// eslint-disable-next-line no-control-regex
const BAD_XML = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g;
const xml = (s: string) => s.replace(BAD_XML, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Neutralises spreadsheet formula injection in a text cell. */
export function safeText(v: string) {
  const s = v.length > 32_000 ? `${v.slice(0, 32_000)}…` : v;
  return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
}

const colName = (i: number) => { let s = ""; for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };
const serial = (d: Date) => d.getTime() / 86_400_000 + 25569;

function cell(ref: string, v: unknown, type: ColumnType): string {
  if (v === null || v === undefined || v === "") return "";
  if (type === "money") {
    const n = typeof v === "bigint" ? Number(v) / 100 : Number(v);
    if (Number.isFinite(n)) return `<c r="${ref}" s="${STYLE.money}"><v>${n}</v></c>`;
  }
  if (type === "number" || type === "integer") {
    const n = typeof v === "bigint" ? Number(v) : Number(v);
    if (Number.isFinite(n)) return `<c r="${ref}" s="${STYLE[type]}"><v>${n}</v></c>`;
  }
  if ((type === "date" || type === "datetime") && (v instanceof Date || typeof v === "string")) {
    const d = v instanceof Date ? v : new Date(v);
    if (!Number.isNaN(d.getTime())) {
      // Dates are calendar dates (UTC midnight); timestamps are shown in India time.
      const x = type === "datetime" ? serial(new Date(d.getTime() + 330 * 60_000)) : Math.floor(serial(d));
      return `<c r="${ref}" s="${STYLE[type]}"><v>${x}</v></c>`;
    }
  }
  const text = typeof v === "boolean" ? (v ? "Yes" : "No") : Array.isArray(v) ? v.join(", ") : String(v);
  return `<c r="${ref}" t="inlineStr" s="${STYLE.text}"><is><t xml:space="preserve">${xml(safeText(text))}</t></is></c>`;
}

function sheetXml(s: Sheet) {
  const rows = s.rows.slice(0, MAX_ROWS);
  const last = colName(Math.max(0, s.columns.length - 1));
  const cols = s.columns.map((c, i) => {
    const longest = Math.max(c.header.length, ...rows.slice(0, 200).map((r) => { const v = r[c.key]; return v === null || v === undefined ? 0 : String(v instanceof Date ? "00 Mmm 0000" : v).length; }));
    const w = c.width ?? Math.min(60, Math.max(10, c.type === "money" ? 14 : c.type === "date" ? 13 : c.type === "datetime" ? 18 : longest + 2));
    return `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`;
  }).join("");
  const head = `<row r="1">${s.columns.map((c, i) => `<c r="${colName(i)}1" t="inlineStr" s="${STYLE.header}"><is><t xml:space="preserve">${xml(c.header)}</t></is></c>`).join("")}</row>`;
  const body = rows.map((r, ri) => `<row r="${ri + 2}">${s.columns.map((c, ci) => cell(`${colName(ci)}${ri + 2}`, r[c.key], c.type ?? "text")).join("")}</row>`).join("");
  const ref = `A1:${last}${rows.length + 1}`;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><dimension ref="${ref}"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${cols}</cols><sheetData>${head}${body}</sheetData><autoFilter ref="${ref}"/></worksheet>`;
}

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="3"><numFmt numFmtId="164" formatCode="dd mmm yyyy"/><numFmt numFmtId="165" formatCode="&quot;₹&quot;#,##0.00"/><numFmt numFmtId="166" formatCode="dd mmm yyyy hh:mm"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/><family val="2"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF16161A"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="8"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="166" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="1" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

/** A valid sheet name: at most 31 characters, none of []:*?/\, unique in the workbook. */
function sheetNames(sheets: Sheet[]) {
  const seen = new Set<string>();
  return sheets.map((s) => {
    const base = (s.name.replace(/[[\]:*?/\\]/g, " ").replace(/^'+|'+$/g, "").trim() || "Sheet").slice(0, 31);
    let n = base; let i = 2;
    while (seen.has(n.toLowerCase())) n = `${base.slice(0, 28)} ${i++}`;
    seen.add(n.toLowerCase());
    return n;
  });
}

export function workbook(sheets: Sheet[], meta: { title: string; createdAt?: Date }) {
  const names = sheetNames(sheets.length ? sheets : [{ name: "Empty", columns: [{ header: "No data", key: "x" }], rows: [] }]);
  const list = sheets.length ? sheets : [{ name: "Empty", columns: [{ header: "No data", key: "x" }], rows: [] }];
  const defined = list.map((s, i) => `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${xml(names[i]!.replace(/'/g, "''"))}'!$A$1:$${colName(Math.max(0, s.columns.length - 1))}$${Math.min(s.rows.length, MAX_ROWS) + 1}</definedName>`).join("");
  const created = (meta.createdAt ?? new Date()).toISOString().replace(/\.\d+Z$/, "Z");
  const files: [string, string][] = [
    ["[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>${list.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`],
    ["_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`],
    ["docProps/core.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${xml(meta.title)}</dc:title><dc:creator>Works Beyond client portal</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${created}</dcterms:created></cp:coreProperties>`],
    ["xl/workbook.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView/></bookViews><sheets>${list.map((_, i) => `<sheet name="${xml(names[i]!)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets><definedNames>${defined}</definedNames></workbook>`],
    ["xl/_rels/workbook.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${list.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ["xl/styles.xml", STYLES],
    ...list.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheetXml(s)] as [string, string]),
  ];
  return zip(files.map(([name, text]) => ({ name, data: Buffer.from(text, "utf8") })));
}

/** A plain ZIP archive (deflate, UTF-8 names). */
function zip(entries: { name: string; data: Buffer }[]) {
  const now = new Date();
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | Math.floor(now.getSeconds() / 2);
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const locals: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const e of entries) {
    const name = Buffer.from(e.name, "utf8");
    const comp = deflateRawSync(e.data, { level: 6 });
    const crc = crc32(e.data) >>> 0;
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(8, 8); h.writeUInt16LE(time, 10); h.writeUInt16LE(date, 12);
    h.writeUInt32LE(crc, 14); h.writeUInt32LE(comp.length, 18); h.writeUInt32LE(e.data.length, 22); h.writeUInt16LE(name.length, 26); h.writeUInt16LE(0, 28);
    locals.push(h, name, comp);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(8, 10); c.writeUInt16LE(time, 12); c.writeUInt16LE(date, 14);
    c.writeUInt32LE(crc, 16); c.writeUInt32LE(comp.length, 20); c.writeUInt32LE(e.data.length, 24); c.writeUInt16LE(name.length, 28); c.writeUInt16LE(0, 30); c.writeUInt16LE(0, 32);
    c.writeUInt16LE(0, 34); c.writeUInt16LE(0, 36); c.writeUInt32LE(0, 38); c.writeUInt32LE(offset, 42);
    central.push(c, name);
    offset += h.length + name.length + comp.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(0, 4); end.writeUInt16LE(0, 6); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16); end.writeUInt16LE(0, 20);
  return Buffer.concat([...locals, cd, end]);
}

export const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
/** "works-beyond-clients-2026-12-25-1430.xlsx": unique to the minute, safe in a header. */
export const xlsxName = (what: string) => {
  const ist = new Date(Date.now() + 330 * 60_000).toISOString();
  return `works-beyond-${what.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60)}-${ist.slice(0, 10)}-${ist.slice(11, 13)}${ist.slice(14, 16)}${ist.slice(17, 19)}.xlsx`;
};
