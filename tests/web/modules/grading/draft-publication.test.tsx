import type { GradeRead } from "@bod/api-client";

import { DraftPublication } from "@modules/grading/gradebook/components/DraftPublication";
import "@modules/grading/i18n";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { render } from "../../render";

const publish = vi.fn();
vi.mock("@modules/grading/gradebook/api", () => ({ useGradeActions: () => ({ publish }) }));
vi.mock("@core/ui/feedback/toast", () => ({ toast: { success: vi.fn() } }));
afterEach(cleanup);

it("publikuje jen vybrane revize a po chybe neopakuje uspesne zverejneni", async () => {
  const drafts = ["Ada", "Ben", "Cyril", "Dana"].map((name, index) => ({
    name,
    grade: {
      id: name,
      revision: index + 1,
      status: "draft",
      graded_on: "2026-10-12",
      weight: "1",
      value: "2",
    } as GradeRead,
  }));
  const client = new QueryClient();
  render(
    <QueryClientProvider client={client}>
      <DraftPublication drafts={drafts} disabled={false} />
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: /Zveřejnit koncepty/ }));
  fireEvent.click(await screen.findByRole("checkbox", { name: /Ben/ }));
  publish.mockResolvedValueOnce({}).mockRejectedValueOnce(new Error()).mockResolvedValue({});
  fireEvent.click(screen.getByRole("button", { name: "Zveřejnit vybrané (3)" }));
  await waitFor(() => expect(publish).toHaveBeenCalledTimes(2));
  const retry = await screen.findByRole("button", { name: "Zveřejnit vybrané (2)" });
  await waitFor(() => expect(retry).toBeEnabled());
  fireEvent.click(retry);
  await waitFor(() => expect(publish).toHaveBeenCalledTimes(4));
  expect(publish.mock.calls.map(([id, body]) => [id, body.expected_revision])).toEqual([
    ["Ada", 1],
    ["Cyril", 3],
    ["Cyril", 3],
    ["Dana", 4],
  ]);
});
