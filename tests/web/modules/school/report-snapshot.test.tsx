import { CollectionSnapshots } from "@modules/school/administration/collections/components/CollectionSnapshots";
import { useCollectionReview } from "@modules/school/administration/collections/hooks/useCollectionReview";
import { ReportAccessContext } from "@modules/school/administration/collections/hooks/useReportAccess";
import "@modules/school/i18n";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { render } from "../../render";

const { preview, snapshot } = vi.hoisted(() => ({ preview: vi.fn(), snapshot: vi.fn() }));
vi.mock("@modules/school/administration/collections/api", async () => {
  const { useMutation } = await import("@tanstack/react-query");
  return {
    reporting: { preview, snapshots: () => ({ queryKey: ["versions"], queryFn: async () => [] }) },
    useReportingActions: () => {
      const command = useMutation({ mutationFn: (args: unknown[]) => snapshot(...args) });
      return { ...command, snapshot: (...args: unknown[]) => command.mutateAsync(args) };
    },
  };
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
function View() {
  const review = useCollectionReview("collection");
  return <CollectionSnapshots id="collection" review={review} />;
}
function mount() {
  const client = new QueryClient();
  const tree = (approve: boolean) => (
    <QueryClientProvider client={client}>
      <ReportAccessContext.Provider
        value={{ approve, read: true, write: false, history: true, export: false }}
      >
        <View />
      </ReportAccessContext.Provider>
    </QueryClientProvider>
  );
  const { rerender } = render(tree(true));
  return (approve: boolean) => rerender(tree(approve));
}
const plan = {
  collection_id: "collection",
  source_revision: "old",
  confirmation_available: true,
  issues: [],
  record_count: 1,
  student_count: 1,
};
const click = async (name: string) => fireEvent.click(await screen.findByRole("button", { name }));
it("requires a fresh report check after a snapshot conflict", async () => {
  preview.mockResolvedValueOnce(plan).mockResolvedValueOnce({ ...plan, source_revision: "new" });
  snapshot.mockRejectedValueOnce(
    Object.assign(new Error("Conflict"), { status: 409, reason: "registry_snapshot_stale" }),
  );
  mount();
  await click("Zkontrolovat data");
  await click("Uložit verzi");
  await screen.findByText(/Podklady neodpovídají výběru/);
  expect(screen.queryByText("Uložit verzi")).toBeNull();
  await click("Zkontrolovat data");
  await screen.findByText("Uložit verzi");
  expect(snapshot).toHaveBeenCalledOnce();
  expect(screen.queryByText(/Podklady neodpovídají výběru/)).toBeNull();
});
it("discards the preview when approval is withdrawn", async () => {
  preview.mockResolvedValueOnce(plan);
  const setApproval = mount();
  await click("Zkontrolovat data");
  await screen.findByText("Uložit verzi");
  setApproval(false);
  expect(screen.queryByText("Uložit verzi")).toBeNull();
  expect(screen.queryByText("Zkontrolovat data")).toBeNull();
  setApproval(true);
  expect(screen.queryByText("Uložit verzi")).toBeNull();
  expect(snapshot).not.toHaveBeenCalled();
});
