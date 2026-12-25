import "server-only";
import { UPLOAD_LIMITS } from "./shared";

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/**
 * Accepts only the PNG the browser produced after cleaning the upload (any PNG or JPEG the user picked is
 * decoded and re-encoded there, which also drops metadata). Checks magic bytes, the header chunk,
 * size and dimensions. SVG, GIF, scripts and anything else are refused.
 */
export function checkSignaturePng(dataUrl: string) {
  const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!m) throw new Error("Upload a PNG or JPEG image of your signature.");
  const bytes = Buffer.from(m[1]!, "base64");
  if (bytes.byteLength > UPLOAD_LIMITS.pngBytes) throw new Error("That image is too large. Crop it closer to the signature.");
  if (bytes.byteLength < 100 || !PNG_MAGIC.every((b, i) => bytes[i] === b)) throw new Error("That file is not a valid image.");
  // The first chunk must be IHDR: length 13, then width, height, bit depth, colour type.
  if (bytes.readUInt32BE(8) !== 13 || bytes.toString("ascii", 12, 16) !== "IHDR") throw new Error("That file is not a valid image.");
  const width = bytes.readUInt32BE(16);
  const height = bytes.readUInt32BE(20);
  if (width < UPLOAD_LIMITS.minW || height < UPLOAD_LIMITS.minH) throw new Error("That image is too small to print clearly. Use a sharper photo or scan.");
  if (width > UPLOAD_LIMITS.maxW || height > UPLOAD_LIMITS.maxH) throw new Error("That image is too large. Crop it closer to the signature.");
  if (bytes.toString("ascii", bytes.byteLength - 8, bytes.byteLength - 4) !== "IEND") throw new Error("That image is incomplete. Try uploading it again.");
  return { bytes: new Uint8Array(bytes), width, height };
}
