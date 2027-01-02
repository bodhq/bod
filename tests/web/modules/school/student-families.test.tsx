import type { FamilyLinkChange } from "@bod/api-client";
import type { User } from "@core/auth/api";

import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import { StudentFamilies } from "@modules/school/families/components/StudentFamilies";
import "@modules/school/i18n";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { mountWorkspace } from "../../fixtures/workspace";
import { mustExist } from "../../must-exist";
import { openActions } from "../../render";

const original = apiClient.getConfig().baseUrl;
afterEach(() => {
  cleanup();
  useAuthStore.setState({ user: null });
  apiClient.setConfig({ baseUrl: original });
  vi.unstubAllGlobals();
});

const people = [
  ["student", "Eva", "student"],
  ["sibling", "Petr", "student"],
  ["old", "Anna", "parent"],
  ["new", "Jan", "contact"],
].map(([person_id, first_name, role]) => ({
  person_id,
  first_name,
  last_name: "Novák",
  school_roles: [role],
  is_active: true,
}));

async function edit(mismatch = "") {
  const writes: Request[] = [];
  useAuthStore.getState().setSessionUser({
    id: "staff",
    active_role: "admin",
    permissions: ["school.manage"],
  } as User);
  vi.stubGlobal("fetch", async (req: Request) => {
    const path = new URL(req.url).pathname;
    if (path.endsWith("/people")) return Response.json(people);
    if (path.endsWith("/parent-students"))
      return Response.json([{ student_id: "student", parent_id: "old" }]);
    if (path.endsWith("/preview")) {
      const changes: FamilyLinkChange[] = (await req.json()).changes;
      const impacts = changes.map(({ student_id, parent_id, operation }) => ({
        student_id,
        parent_id,
        revoked_grants: Number(operation === "unlink"),
        retained_grants: 0,
      }));
      return Response.json({
        changes:
          mismatch === "child" ? changes.map((c) => ({ ...c, student_id: "sibling" })) : changes,
        impacts: mismatch === "impact" ? [] : impacts,
        preview_revision: "r1",
        confirmation_available: true,
        revoked_grants: impacts[0]?.revoked_grants,
      });
    }
    if (path.endsWith("/confirm")) writes.push(req.clone());
    return Response.json({});
  });
  const view = mountWorkspace(<StudentFamilies studentId="student" />);
  const menu = openActions(await screen.findByRole("button", { name: /Akce: Eva/ }));
  fireEvent.click(within(menu).getByText("Upravit rodiče"));
  const dialog = within(screen.getByRole("dialog"));
  const save = dialog.getByRole("button", { name: "Uložit přiřazení" });
  expect(save).toBeDisabled();
  fireEvent.click(dialog.getByRole("checkbox", { name: /Anna/ }));
  return { view, writes, dialog, save };
}

it("shows revoked rights and saves only the reviewed student and parent pair", async () => {
  const { writes, dialog, save } = await edit();
  await dialog.findByText(/Počet oprávnění, která budou odebrána: 1/);
  fireEvent.change(dialog.getByRole("searchbox"), { target: { value: "jan" } });
  expect(dialog.queryByRole("checkbox", { name: /Anna/ })).toBeNull();
  fireEvent.click(save);
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(await mustExist(writes[0]).json()).toMatchObject({
    changes: [{ operation: "unlink", parent_id: "old", student_id: "student" }],
    expected_revision: "r1",
  });
});

it.each(["child", "impact"])("rejects a mismatched family preview (%s)", async (mismatch) => {
  const { dialog, save } = await edit(mismatch);
  await dialog.findByText(/Změny nelze potvrdit/);
  expect(save).toBeDisabled();
});

it("does not restore an unconfirmed removal after switching to a sibling and back", async () => {
  const { view, save } = await edit();
  await waitFor(() => expect(save).toBeEnabled());
  view.rerender(<StudentFamilies studentId="sibling" />);
  await screen.findByText(/Petr Novák/);
  view.rerender(<StudentFamilies studentId="student" />);
  expect(screen.queryByRole("dialog")).toBeNull();
});
