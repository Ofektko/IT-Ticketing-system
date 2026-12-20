/**
 * Detects an upload's real type from its first bytes ("magic numbers").
 * The browser's `file.type` is just a claim the sender controls; a script or HTML page
 * renamed to photo.png would pass a MIME check but not this one.
 */
export function sniffType(head: Uint8Array): string | null {
  const starts = (sig: number[], at = 0) => sig.every((b, i) => head[at + i] === b);
  if (starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (starts([0xff, 0xd8, 0xff])) return "image/jpeg";
  if (starts([0x47, 0x49, 0x46, 0x38])) return "image/gif"; // GIF8
  if (starts([0x52, 0x49, 0x46, 0x46]) && starts([0x57, 0x45, 0x42, 0x50], 8)) return "image/webp"; // RIFF....WEBP
  if (starts([0x25, 0x50, 0x44, 0x46, 0x2d])) return "application/pdf"; // %PDF-
  return null;
}

/** True when the file's content matches the type it claims. */
export async function contentMatchesType(file: Blob) {
  const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  return sniffType(head) === file.type;
}
