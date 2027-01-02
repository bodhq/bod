import type { User } from "@core/auth/api";

import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import "@modules/school/i18n";
import { ReconcileStudents } from "@modules/school/registry/reconciliation/components/ReconcileStudents";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { mountWorkspace as mount } from "../../fixtures/workspace";

const original = apiClient.getConfig().baseUrl;
afterEach(() => {
  cleanup();
  useAuthStore.setState({ user: null });
  vi.unstubAllGlobals();
  apiClient.setConfig({ baseUrl: original });
});

function setup(manage = false) {
  const close = vi.fn();
  const accounts = ["anna", "petr", "former"].map((account_id) => ({
    account_id,
    username: account_id,
    is_active: account_id !== "former",
  }));
  useAuthStore.getState().setSessionUser({
    id: "staff",
    permissions: manage ? ["school.manage"] : ["users.manage"],
  } as User);
  const previews: string[][] = [];
  const contexts: string[][] = [];
  const confirmed: unknown[] = [];
  const transform = vi.fn((ids: string[]) => ids);
  vi.stubGlobal("fetch", async (req: Request) => {
    const path = new URL(req.url).pathname;
    if (path.endsWith("/accounts")) return Response.json(accounts);
    const body = await req.json();
    if (path.endsWith("/school-context")) {
      contexts.push(body.account_ids);
      return Response.json({
        class_enrollments: [],
        explicit_group_memberships: [],
        derived_class_memberships: [],
      });
    }
    if (path.endsWith("/preview")) {
      previews.push(body.account_ids);
      const entries = transform(body.account_ids).map((account_id) => ({
        account_id,
        status: account_id === "petr" ? "possible_match" : "ready",
        candidates:
          account_id === "petr"
            ? [{ registry_student_id: "r", first_name: "Petr", last_name: "Malý" }]
            : [],
      }));
      return Response.json({
        entries,
        confirmation_available: !body.account_ids.includes("petr"),
        preview_revision: String(previews.length).repeat(64),
      });
    }
    if (path.endsWith("/confirm")) {
      confirmed.push(body);
      return Response.json({ students: [{ id: "new" }] });
    }
    return new Response(null, { status: 404 });
  });
  mount(<ReconcileStudents onClose={close} />);
  return { close, confirmed, contexts, previews, transform };
}

const preview = () =>
  fireEvent.click(screen.getByRole("button", { name: "Zkontrolovat převzetí" }));

const submit = "Vytvořit osoby a propojit účty";

it.each([
  true,
  false,
])("reviews only conflict-free active accounts with school access %s", async (manage) => {
  const { close, confirmed, contexts, previews } = setup(manage);
  fireEvent.click(await screen.findByRole("button", { name: "Vybrat načtené aktivní (2)" }));
  preview();
  await screen.findByText("Petr Malý");
  expect(screen.getByRole("button", { name: submit })).toBeDisabled();
  fireEvent.click(screen.getByText("Ponechat jen účty bez konfliktu"));
  expect(await screen.findByRole("checkbox", { name: "anna" })).toBeChecked();
  expect(screen.getByRole("checkbox", { name: "petr" })).not.toBeChecked();
  preview();
  const save = await screen.findByRole("button", { name: submit });
  expect(save).toBeDisabled();
  expect(confirmed).toEqual([]);
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "  Převod  " } });
  fireEvent.click(save);
  await waitFor(() => expect(confirmed).toHaveLength(1));
  fireEvent.click(await screen.findByRole("button", { name: "Dokončit" }));
  expect(close).toHaveBeenCalledOnce();
  expect(previews).toEqual([["anna", "petr"], ["anna"]]);
  expect(contexts).toEqual(manage ? previews : []);
  expect(confirmed).toMatchObject([
    { account_ids: ["anna"], expected_preview_revision: "2".repeat(64), reason: "Převod" },
  ]);
});

it.each(
  [[], ["other"], ["anna", "other"]].map((ids) => ({ ids })),
)("rejects mismatched preview $ids", async ({ ids }) => {
  const { confirmed, transform } = setup();
  transform.mockReturnValue(ids);
  fireEvent.click(await screen.findByRole("checkbox", { name: "anna" }));
  preview();
  await screen.findByText(/Podklady se změnily/);
  expect(screen.queryByRole("button", { name: submit })).toBeNull();
  expect(confirmed).toEqual([]);
});
