import { Blob as NodeBlob } from "node:buffer";
import { createHash, webcrypto } from "node:crypto";

import { apiClient } from "@core/api/client";
import { reporting } from "@modules/school/administration/collections/api";
import "@modules/school/i18n";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const bytes = Uint8Array.of(60, 120, 62, 0x9e, 60, 47, 120, 62);
const snapshot = {
  id: "test",
  collection_id: "group",
  filename: "test.xml",
  export_sha256: createHash("sha256").update(bytes).digest("hex"),
};
const create = vi.fn(() => "blob:test");
const fetchFile = vi.fn();
const xml = "application/xml; charset=windows-1250";
beforeEach(() => {
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  vi.stubGlobal("crypto", webcrypto);
  vi.stubGlobal("Blob", NodeBlob);
  vi.stubGlobal("fetch", fetchFile);
  vi.stubGlobal(
    "URL",
    class extends URL {
      static createObjectURL = create;
      static revokeObjectURL = vi.fn();
    },
  );
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  vi.useFakeTimers();
});
afterEach(() => {
  vi.runOnlyPendingTimers();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  apiClient.setConfig({ baseUrl: "" });
});
function reply(data: Uint8Array, type = xml) {
  fetchFile.mockResolvedValueOnce(new Response(data, { headers: { "content-type": type } }));
}
it("saves the original Windows-1250 bytes only after checking the snapshot", async () => {
  reply(bytes);
  await reporting.download(snapshot, vi.fn());
  expect(HTMLAnchorElement.prototype.click).toHaveBeenCalledOnce();
  vi.advanceTimersByTime(60000);
  expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:test");
});
it("blocks a different file even if size and MIME type match", async () => {
  reply(bytes.map((x) => (x === 0x9e ? 0x9a : x)));
  await expect(reporting.download(snapshot, vi.fn())).rejects.toThrow(/neshoduje/);
  expect(create).not.toHaveBeenCalled();
});
it("rejects a non-XML response", async () => {
  reply(bytes, "text/html");
  await expect(reporting.download(snapshot, vi.fn())).rejects.toThrow(/XML/);
  expect(create).not.toHaveBeenCalled();
});
it("requires a checksum before fetching a report", async () => {
  await expect(reporting.download({ ...snapshot, export_sha256: null }, vi.fn())).rejects.toThrow(
    /nelze ověřit/,
  );
  expect(fetchFile).not.toHaveBeenCalled();
});
it("checks the session again after digesting the file", async () => {
  reply(bytes);
  const session = vi
    .fn()
    .mockImplementationOnce(() => {})
    .mockImplementationOnce(() => {})
    .mockImplementation(() => {
      throw new Error("changed");
    });
  await expect(reporting.download(snapshot, session)).rejects.toThrow("changed");
  expect(create).not.toHaveBeenCalled();
});
