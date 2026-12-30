import { attachmentFormats } from "@bod/api-client/media-formats.gen";
import {
  appendMediaFiles,
  isMediaImage,
  isMediaSource,
  mediaAccept,
  mediaExtensionCount,
  mediaFormat,
  mediaImageAccept,
  mediaPath,
  mediaPreview,
  mediaType,
  selectMediaFiles,
  validMediaFile,
} from "@core/media/upload";
import { expect, it } from "vitest";

it("keeps every picker, preview and byte limit aligned with the generated catalog", () => {
  const all = new Set(mediaAccept.split(","));
  const images = new Set(mediaImageAccept.split(","));
  const extensions = new Set<string>();
  for (const format of attachmentFormats) {
    const image = format.type.startsWith("image/");
    expect(all.has(format.type)).toBe(true);
    expect(images.has(format.type)).toBe(image);
    expect(mediaPreview(format.type)).toBe(format.preview);
    expect(isMediaImage(format.type)).toBe(image && format.preview === "inline");
    expect(isMediaSource(format.type)).toBe(format.source);
    expect(mediaFormat(format.type)).toBe(format.extensions[0].toUpperCase());
    for (const extension of format.extensions) {
      expect(extensions.has(extension)).toBe(false);
      extensions.add(extension);
      expect(all.has(`.${extension}`)).toBe(true);
      expect(images.has(`.${extension}`)).toBe(image);
      const name = `výuka.1.${extension.toUpperCase()}`;
      const file = new File(["data"], name, { type: "application/octet-stream" });
      expect(mediaType(file)).toBe(format.type);
      expect(mediaFormat(format.type, name)).toBe(extension.toUpperCase());
      Object.defineProperty(file, "size", { value: format.limit, configurable: true });
      expect(validMediaFile(file)).toBe(true);
      Object.defineProperty(file, "size", { value: format.limit + 1 });
      expect(validMediaFile(file)).toBe(false);
    }
  }
  expect(mediaExtensionCount).toBe(extensions.size);
});

it("retains existing attachments and rejects invalid or excess selections in order", () => {
  const make = (name: string, modified = 1) => new File(["A"], name, { lastModified: modified });
  const old = make("a.txt"),
    copy = make("a.txt"),
    updated = make("a.txt", 2),
    extra = make("b.txt");
  const empty = new File([], "c.txt"),
    unknown = make(".txt");
  const incoming = [empty, copy, unknown, updated, extra];
  const { files, rejected } = selectMediaFiles([old], incoming, 2);
  expect(files.map((f) => f.lastModified)).toEqual([1, 2]);
  expect(files[0]).toBe(old);
  expect(rejected.map((f) => f.name)).toEqual(["c.txt", ".txt", "b.txt"]);
  expect(appendMediaFiles([old], incoming, 2)).toBeNull();
  expect(appendMediaFiles([old], [copy, updated], 2)).toHaveLength(2);
  expect(mediaPath("a/b?#")).toBe("/api/v1/media/files/a%2Fb%3F%23");
});
