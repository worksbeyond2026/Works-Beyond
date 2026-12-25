/**
 * File type detection from content (magic bytes), never from the name or the browser's claim.
 * Pure, so it can be used anywhere and tested on its own.
 */
export type Detected = { type: string; label: string; previewable: "image" | "pdf" | "video" | "audio" | null; exts: string[] };

const T = (type: string, label: string, exts: string[], previewable: Detected["previewable"] = null): Detected => ({ type, label, exts, previewable });
const at = (b: Uint8Array, off: number, bytes: number[]) => bytes.every((x, i) => b[off + i] === x);
const ascii = (b: Uint8Array, off: number, s: string) => at(b, off, [...s].map((c) => c.charCodeAt(0)));

/** Executables and scripts are refused whatever they are called. */
export function looksExecutable(b: Uint8Array) {
  return at(b, 0, [0x4d, 0x5a]) || at(b, 0, [0x7f, 0x45, 0x4c, 0x46]) || at(b, 0, [0xca, 0xfe, 0xba, 0xbe]) || at(b, 0, [0xcf, 0xfa, 0xed, 0xfe]) || at(b, 0, [0xce, 0xfa, 0xed, 0xfe]) || at(b, 0, [0xfe, 0xed, 0xfa, 0xce]) || ascii(b, 0, "#!");
}

export function detectType(b: Uint8Array, filename: string): Detected | null {
  const ext = (filename.match(/\.([a-z0-9]{1,8})$/i)?.[1] ?? "").toLowerCase();
  if (looksExecutable(b)) return null;
  if (ascii(b, 0, "%PDF-")) return ext === "ai" ? T("application/postscript", "Illustrator file", ["ai"]) : T("application/pdf", "PDF", ["pdf"], "pdf");
  if (at(b, 0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return T("image/png", "PNG image", ["png"], "image");
  if (at(b, 0, [0xff, 0xd8, 0xff])) return T("image/jpeg", "JPEG image", ["jpg", "jpeg"], "image");
  if (ascii(b, 0, "GIF87a") || ascii(b, 0, "GIF89a")) return T("image/gif", "GIF image", ["gif"], "image");
  if (ascii(b, 0, "RIFF") && ascii(b, 8, "WEBP")) return T("image/webp", "WebP image", ["webp"], "image");
  if (ascii(b, 0, "RIFF") && ascii(b, 8, "WAVE")) return T("audio/wav", "WAV audio", ["wav"], "audio");
  if (ascii(b, 0, "8BPS")) return T("image/vnd.adobe.photoshop", "Photoshop file", ["psd"]);
  if (ascii(b, 4, "ftyp")) {
    const brand = String.fromCharCode(...b.subarray(8, 12));
    if (/^(heic|heix|mif1)$/.test(brand)) return T("image/heic", "HEIC image", ["heic"]);
    if (brand === "qt  ") return T("video/quicktime", "QuickTime video", ["mov"]);
    if (/^M4A/.test(brand)) return T("audio/mp4", "M4A audio", ["m4a"], "audio");
    return T("video/mp4", "MP4 video", ["mp4", "m4v"], "video");
  }
  if (at(b, 0, [0x1a, 0x45, 0xdf, 0xa3])) return T("video/webm", "WebM video", ["webm", "mkv"], "video");
  if (ascii(b, 0, "ID3") || at(b, 0, [0xff, 0xfb]) || at(b, 0, [0xff, 0xf3])) return T("audio/mpeg", "MP3 audio", ["mp3"], "audio");
  if (at(b, 0, [0x50, 0x4b, 0x03, 0x04]) || at(b, 0, [0x50, 0x4b, 0x05, 0x06])) {
    const office: Record<string, [string, string]> = {
      docx: ["application/vnd.openxmlformats-officedocument.wordprocessingml.document", "Word document"],
      xlsx: ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Excel workbook"],
      pptx: ["application/vnd.openxmlformats-officedocument.presentationml.presentation", "PowerPoint deck"],
      fig: ["application/octet-stream", "Figma file"], sketch: ["application/octet-stream", "Sketch file"], xd: ["application/octet-stream", "XD file"],
    };
    const o = office[ext];
    return o ? T(o[0], o[1], [ext]) : T("application/zip", "ZIP archive", ["zip"]);
  }
  // Plain text (txt, csv, md, srt, svg kept as download only): valid UTF-8 without NUL bytes.
  if (["txt", "csv", "md", "srt", "vtt", "svg", "json"].includes(ext) && isText(b)) {
    const label: Record<string, string> = { txt: "Text file", csv: "CSV file", md: "Markdown file", srt: "Subtitles", vtt: "Subtitles", svg: "SVG image", json: "JSON file" };
    return T(ext === "csv" ? "text/csv" : ext === "svg" ? "image/svg+xml" : ext === "json" ? "application/json" : "text/plain", label[ext]!, [ext]);
  }
  return null;
}

function isText(b: Uint8Array) {
  if (b.includes(0)) return false;
  try { new TextDecoder("utf-8", { fatal: true }).decode(b.subarray(0, Math.max(0, b.length - 4))); return true; } catch { return false; }
}
