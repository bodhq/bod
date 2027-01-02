import type { User } from "@core/auth/api";

import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import "@modules/timetable/i18n";
import { ExtraDetail } from "@modules/timetable/substitution/extra/components/ExtraDetail";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { mountWorkspace as mount } from "../../fixtures/workspace";
import { mustExist } from "../../must-exist";

const original = apiClient.getConfig().baseUrl;
afterEach(() => {
  cleanup();
  useAuthStore.setState({ user: null });
  vi.unstubAllGlobals();
  apiClient.setConfig({ baseUrl: original });
});

function setup(conflict = false, responseId?: string) {
  useAuthStore.getState().setSessionUser({
    id: "staff",
    active_role: "admin",
    permissions: ["timetable.extra.review"],
  } as User);
  const writes: Request[] = [];
  const close = vi.fn();
  vi.stubGlobal("fetch", async (req: Request) => {
    const path = new URL(req.url).pathname;
    if (req.method !== "GET") {
      writes.push(req.clone());
      return Response.json({});
    }
    if (!path.endsWith("/context")) return Response.json([]);
    const id = responseId ?? path.split("/").at(-2);
    return Response.json({
      revision: "revision-" + id,
      request: {
        id,
        status: "proposed",
        note: "Návrh " + id,
        created_by: "author",
        starts_at: "2030-01-08T10:00:00Z",
        ends_at: "2030-01-08T11:00:00Z",
        subject_id: "math",
        group_id: "group",
        teacher_id: "teacher",
        room_id: null,
      },
      findings: conflict ? [{ severity: "error", code: "room_conflict", message: "Obsazeno" }] : [],
    });
  });
  const view = mount(<ExtraDetail id="a" onClose={close} />);
  return { writes, close, view };
}

it.each([true, false])("reviews only the selected hour with conflict=%s", async (conflict) => {
  const { writes, close } = setup(conflict);
  const decisions = within(await screen.findByRole("radiogroup"));
  fireEvent.click(decisions.getByText("Schválit výuku"));
  if (conflict) {
    expect(screen.getByRole("button", { name: "Schválit výuku" })).toBeDisabled();
    fireEvent.click(decisions.getByText("Zamítnout návrh"));
  }
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "  Důvod A  " } });
  fireEvent.click(
    screen.getByRole("button", { name: conflict ? "Zamítnout návrh" : "Schválit výuku" }),
  );
  await waitFor(() => expect(close).toHaveBeenCalledOnce());
  expect(writes).toHaveLength(1);
  expect(mustExist(writes[0]).url).toMatch(/extra-lesson-requests\/a\/decision$/);
  expect(await mustExist(writes[0]).json()).toMatchObject({
    expected_revision: "revision-a",
    decision: conflict ? "reject" : "publish",
    note: "Důvod A",
  });
});

it("requires a fresh decision after switching proposals", async () => {
  const { view, close } = setup();
  fireEvent.click(within(await screen.findByRole("radiogroup")).getByText("Schválit výuku"));
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Souhlas pro A" } });
  view.rerender(<ExtraDetail id="b" onClose={close} />);
  await screen.findByText("Návrh b");
  expect(screen.getByRole("textbox")).toHaveValue("");
  expect(screen.queryByRole("button", { name: "Schválit výuku" })).toBeNull();
});

it("does not offer decisions for a mismatched response", async () => {
  setup(false, "b");
  await screen.findByText(/změnil|změnila|změnily/i);
  expect(screen.queryByRole("radiogroup")).toBeNull();
  expect(screen.queryByText("Návrh b")).toBeNull();
});
