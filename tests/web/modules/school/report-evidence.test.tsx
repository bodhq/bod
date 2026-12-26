import type { CollectionRead } from "@bod/api-client";

import { File as NodeFile } from "node:buffer";
import { createHash, webcrypto } from "node:crypto";

import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import { ExternalTestForm } from "@modules/school/administration/collections/components/CollectionDetail";
import { ReportAccessContext } from "@modules/school/administration/collections/hooks/useReportAccess";
import "@modules/school/i18n";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { render } from "../../render";

const { load, record } = vi.hoisted(() => ({ load: vi.fn(), record: vi.fn() }));
vi.mock("@modules/school/administration/collections/api", () => ({
  reporting: { snapshots: (id: string) => ({ queryKey: ["versions", id], queryFn: load }) },
}));
vi.mock("@modules/school/administration/api", () => ({
  useSchoolAdministrationActions: () => ({ recordExternalTest: record }),
}));
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});
const data = Uint8Array.of(60, 120, 62, 158, 60, 47, 120, 62);
const hash = createHash("sha256").update(data).digest("hex");
function mount(history: boolean) {
  vi.stubGlobal("crypto", webcrypto);
  vi.stubGlobal("fetch", vi.fn());
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ConfirmProvider>
        <ReportAccessContext.Provider
          value={{ approve: true, write: false, read: true, history, export: false }}
        >
          <ExternalTestForm
            collection={{ id: "collection", profile_id: "test", revision: "one" } as CollectionRead}
            onClose={vi.fn()}
          />
        </ReportAccessContext.Provider>
      </ConfirmProvider>
    </QueryClientProvider>,
  );
}
it("hashes the original local file without uploading it or recording a result", async () => {
  mount(false);
  fireEvent.change(screen.getByLabelText(/Spočítat otisk/), {
    target: { files: [new NodeFile([data], "test.xml")] },
  });
  await screen.findByDisplayValue(hash);
  expect(load).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
  expect(record).not.toHaveBeenCalled();
});
it("matches only the selected collection and invalidates a match after editing", async () => {
  load.mockResolvedValue([
    { collection_id: "collection", export_sha256: hash, number: 3 },
    { collection_id: "other", export_sha256: "a".repeat(64), number: 1 },
  ]);
  mount(true);
  const field = screen.getByLabelText(/SHA-256 souboru/);
  fireEvent.change(field, { target: { value: hash.toUpperCase() } });
  await screen.findByText(/Shoda s verzemi sběru \(3\)/);
  fireEvent.change(field, { target: { value: "a".repeat(64) } });
  await screen.findByText(/Otisk neodpovídá/);
  expect(screen.queryByText(/Shoda s verzemi sběru/)).toBeNull();
  expect(record).not.toHaveBeenCalled();
});
