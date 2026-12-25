import "server-only";
import { existsSync } from "node:fs";
import type { Browser } from "playwright-core";
import { PDFDocument } from "pdf-lib";
import { escapeHtml } from "../documents/markup";

/**
 * HTML to PDF with headless Chromium.
 * - One browser per server instance, reused; every render gets its own isolated context.
 * - At most 2 renders at once, 30 s each.
 * - SSRF guard: the page may not load anything from the network. Fonts and images are inlined
 *   as data: URLs, so every http(s), file and other request is aborted.
 * - Output is real vector PDF with selectable text, then pdf-lib sets the document details.
 */
const MAX_CONCURRENT = 2;
const TIMEOUT_MS = 30_000;

let browserPromise: Promise<Browser> | null = null;
let active = 0;
const waiting: (() => void)[] = [];

async function slot() {
  if (active < MAX_CONCURRENT) { active++; return; }
  await new Promise<void>((r) => waiting.push(r));
  active++;
}
function release() {
  active--;
  waiting.shift()?.();
}

const LOCAL_CHROME = [
  process.env.CHROME_PATH,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
];

async function launch(): Promise<Browser> {
  const { chromium } = await import("playwright-core");
  const local = LOCAL_CHROME.find((p) => p && existsSync(p));
  if (local) return chromium.launch({ executablePath: local, headless: true, args: ["--disable-gpu", "--no-first-run"] });
  // Serverless (Vercel, AWS Lambda): a Chromium build made for those runtimes.
  const sparticuz = (await import("@sparticuz/chromium")).default;
  return chromium.launch({ executablePath: await sparticuz.executablePath(), args: sparticuz.args, headless: true });
}

async function browser() {
  if (!browserPromise) {
    browserPromise = launch().then((b) => {
      b.on("disconnected", () => { browserPromise = null; });
      return b;
    }, (e) => { browserPromise = null; throw e; });
  }
  return browserPromise;
}

export type PdfMeta = { title: string; subject: string; keywords: string[]; footer: string };

export async function renderPdf(html: string, meta: PdfMeta): Promise<{ bytes: Uint8Array; pages: number }> {
  let timer: NodeJS.Timeout | undefined;
  const limit = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("PDF rendering timed out")), TIMEOUT_MS * 2); });
  try {
    return await Promise.race([renderOnce(html, meta), limit]);
  } finally {
    clearTimeout(timer);
  }
}

async function renderOnce(html: string, meta: PdfMeta): Promise<{ bytes: Uint8Array; pages: number }> {
  await slot();
  let ctx: Awaited<ReturnType<Browser["newContext"]>> | undefined;
  try {
    const b = await browser();
    ctx = await b.newContext({ javaScriptEnabled: false, offline: true });
    const page = await ctx.newPage();
    page.setDefaultTimeout(TIMEOUT_MS);
    await page.route("**/*", (route) => (route.request().url().startsWith("data:") ? route.continue() : route.abort("blockedbyclient")));
    await page.setContent(html, { waitUntil: "load", timeout: TIMEOUT_MS });
    await page.evaluate(() => document.fonts.ready).catch(() => {});
    const raw = await page.pdf({
      format: "A4",
      printBackground: true,
      preferCSSPageSize: true, // margins come from @page (first page has no top margin for the brand band)
      displayHeaderFooter: true,
      headerTemplate: "<span></span>",
      footerTemplate: `<div style="width:100%;padding:0 18mm;font-family:Helvetica,Arial,sans-serif;font-size:7.5px;color:#8a8a92;display:flex;justify-content:space-between;">
        <span>${escapeHtml(meta.footer)}</span><span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span></div>`,
    });
    const doc = await PDFDocument.load(raw);
    doc.setTitle(meta.title);
    doc.setSubject(meta.subject);
    doc.setAuthor("Works Beyond");
    doc.setCreator("Works Beyond Portal");
    doc.setProducer("Works Beyond Portal");
    doc.setKeywords(meta.keywords);
    doc.setCreationDate(new Date());
    doc.setModificationDate(new Date());
    const bytes = await doc.save({ useObjectStreams: true });
    return { bytes, pages: doc.getPageCount() };
  } finally {
    await ctx?.close().catch(() => {});
    release();
  }
}
