import type { User } from "@core/auth/api";

import { zGroupCandidateFilters } from "@bod/api-client/zod.gen";
import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import { RecordScopeProvider } from "@core/records/scope";
import { FilteredGroupPage } from "@modules/school/groups/components/FilteredGroupPage";
import "@modules/school/i18n";
import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { mountWorkspace } from "../../fixtures/workspace";
import { mustExist } from "../../must-exist";

const original = apiClient.getConfig().baseUrl;
const interval = { start: "2026-09-01", end: "2027-09-01", label: "2026/27" };
const button = (name: string) => screen.getByRole("button", { name });
const student = {
  student_id: "student",
  username: "eva.m",
  class_id: "a",
  class_name: "1.A",
  display_name: "Eva Malá",
};
afterEach(() => {
  cleanup();
  apiClient.setConfig({ baseUrl: original });
  vi.unstubAllGlobals();
  useAuthStore.setState({ user: null });
});

async function preview() {
  const commands: Request[] = [];
  const created = vi.fn();
  const confirm = vi.fn(async () => Response.json({ group: { id: "created" } }));
  useAuthStore
    .getState()
    .setSessionUser({ id: "staff", active_role: "admin", permissions: ["school.manage"] } as User);
  vi.stubGlobal("fetch", async (req: Request) => {
    commands.push(req.clone());
    if (new URL(req.url).pathname.endsWith("/confirm")) return confirm();
    return Response.json({
      id: "review",
      revision: "r1",
      total: 1,
      limit: 10,
      offset: 0,
      expires_at: "2099-01-01T10:00:00Z",
      candidates: [student],
    });
  });
  mountWorkspace(
    <RecordScopeProvider value={{ defaults: { school_year_id: "year" }, interval }}>
      <FilteredGroupPage
        open
        initialClassId="a"
        classes={[{ id: "a", name: "1.A" }]}
        studyFields={[]}
        specializations={[]}
        onClose={vi.fn()}
        onBack={vi.fn()}
        onCreated={created}
      />
    </RecordScopeProvider>,
  );
  expect(button("Zobrazit vybrané žáky")).toBeDisabled();
  expect(screen.getByRole("searchbox")).toHaveAttribute(
    "maxlength",
    String(zGroupCandidateFilters.shape.q.unwrap().unwrap().maxLength),
  );
  fireEvent.change(screen.getByRole("textbox", { name: /^Název skupiny/ }), {
    target: { value: "  Seminář  " },
  });
  fireEvent.click(button("Zobrazit vybrané žáky"));
  await screen.findByText("eva.m");
  expect(await mustExist(commands[0]).json()).toMatchObject({
    group: { name: "Seminář", school_year_id: "year", membership_mode: "explicit" },
    filters: { on_date: interval.start, class_ids: ["a"] },
    valid_to: interval.end,
  });
  return { commands, confirm, created };
}

it("reuses the reviewed revision and command after a lost group creation response", async () => {
  const { commands, confirm, created } = await preview();
  confirm.mockRejectedValueOnce(new TypeError("offline"));
  fireEvent.click(button("Vytvořit skupinu"));
  const retry = await screen.findByRole("button", { name: "Ověřit a zopakovat potvrzení" });
  expect(button("Upravit podmínky")).toBeDisabled();
  expect(created).not.toHaveBeenCalled();
  fireEvent.click(retry);
  await waitFor(() => expect(created).toHaveBeenCalledWith("created"));
  expect(commands).toHaveLength(3);
  expect(mustExist(commands[1]).url).toMatch(/filter-previews\/review\/confirm$/);
  const first = await mustExist(commands[1]).json();
  expect(first).toEqual({ expected_revision: "r1", command_id: expect.any(String) });
  expect(await mustExist(commands[2]).json()).toEqual(first);
});

it("requires a fresh preview after the server invalidates the candidate list", async () => {
  const { confirm, created } = await preview();
  confirm.mockResolvedValueOnce(
    Response.json({ error: { reason: "stale_preview", message: "expired" } }, { status: 409 }),
  );
  fireEvent.click(button("Vytvořit skupinu"));
  await screen.findByText(/Podklady se změnily nebo náhled vypršel/);
  expect(button("Vytvořit skupinu")).toBeDisabled();
  fireEvent.click(button("Upravit podmínky"));
  expect(screen.getByRole("textbox", { name: /^Název skupiny/ })).toHaveValue("  Seminář  ");
  expect(created).not.toHaveBeenCalled();
});

it("removes a candidate preview when the account changes", async () => {
  const { commands } = await preview();
  act(() =>
    useAuthStore.getState().setSessionUser({
      id: "other",
      active_role: "admin",
      permissions: ["school.manage"],
    } as User),
  );
  expect(screen.queryByText("eva.m")).toBeNull();
  expect(screen.queryByRole("button", { name: "Vytvořit skupinu" })).toBeNull();
  expect(commands).toHaveLength(1);
});
