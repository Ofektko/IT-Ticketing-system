import { expect, test } from "@playwright/test";
import { contentMatchesType, sniffType } from "@/lib/file-type";

const bytes = (...b: number[]) => new Uint8Array([...b, ...new Array(16).fill(0)]);

test("recognizes the allowed file types by their first bytes", () => {
  expect(sniffType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toBe("image/png");
  expect(sniffType(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe("image/jpeg");
  expect(sniffType(bytes(0x47, 0x49, 0x46, 0x38, 0x39, 0x61))).toBe("image/gif");
  expect(sniffType(bytes(0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50))).toBe("image/webp");
  expect(sniffType(new TextEncoder().encode("%PDF-1.7\n"))).toBe("application/pdf");
});

test("rejects HTML or scripts that claim to be an image", async () => {
  expect(sniffType(new TextEncoder().encode("<html><script>alert(1)</script>"))).toBeNull();
  const fake = new Blob(["<svg onload=alert(1)>"], { type: "image/png" });
  expect(await contentMatchesType(fake)).toBe(false);
  // A real PDF sent as "image/png" doesn't match either.
  expect(await contentMatchesType(new Blob(["%PDF-1.4"], { type: "image/png" }))).toBe(false);
  expect(await contentMatchesType(new Blob(["%PDF-1.4"], { type: "application/pdf" }))).toBe(true);
});
