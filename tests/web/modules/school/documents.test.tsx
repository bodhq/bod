import type { User } from "@core/auth/api";

import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import { DocumentsView } from "@modules/school/administration/documents/views/DocumentsView";
import "@modules/school/i18n";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { mountWorkspace as mount } from "../../fixtures/workspace";
import { mustExist } from "../../must-exist";

const original = apiClient.getConfig().baseUrl;
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  useAuthStore.setState({ user: null });
  vi.unstubAllGlobals();
  apiClient.setConfig({ baseUrl: original });
});

const previous = {
  id: "version",
  document_id: "document",
  title: "Školní řád",
  document_type: "Řád",
  version_label: "1",
  source_reference: "Původní zdroj",
  owner_user_id: "other",
  valid_from: "2025-09-01",
  valid_to: "2026-09-01",
  revision: "a".repeat(64),
};

function setup() {
  vi.setSystemTime(new Date("2026-12-10T12:00:00Z"));
  const writes: Request[] = [];
  useAuthStore.getState().setSessionUser({
    id: "staff",
    username: "admin",
    permissions: ["school.manage", "users.manage"],
  } as User);
  vi.stubGlobal("fetch", async (req: Request) => {
    if (req.method !== "GET") {
      writes.push(req.clone());
      return Response.json({});
    }
    return Response.json(req.url.includes("/registry/documents") ? [previous] : []);
  });
  mount(<DocumentsView institution="school" />);
  return writes;
}

it("approves the reviewed version with its original revision and a nonblank note", async () => {
  const writes = setup();
  const name = "Zaznamenat schválení";
  fireEvent.click(await screen.findByRole("button", { name }));
  const dialog = within(screen.getByRole("dialog"));
  const save = dialog.getByRole("button", { name });
  expect(save).toBeDisabled();
  fireEvent.change(dialog.getByRole("textbox"), { target: { value: "  Rada školy  " } });
  fireEvent.click(save);
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(mustExist(writes[0]).url).toMatch(/documents\/version\/approval$/);
  expect(await mustExist(writes[0]).json()).toMatchObject({
    note: "Rada školy",
    expected_revision: previous.revision,
  });
});

it.each([
  false,
  true,
])("saves the document scope and exclusive end date (version=%s)", async (version) => {
  const writes = setup();
  fireEvent.click(
    await screen.findByRole("button", { name: version ? "Přidat novou verzi" : "Přidat dokument" }),
  );
  const dialog = within(screen.getByRole("dialog"));
  const field = (name: RegExp) => dialog.getByRole("textbox", { name });
  const fill = (name: RegExp, value: string) =>
    fireEvent.change(field(name), { target: { value } });
  fill(/^Název/, "  Nový řád  ");
  if (version) expect(field(/^Druh dokumentu/)).toBeDisabled();
  else fill(/^Druh dokumentu/, "Řád");
  fill(/^Verze/, "2");
  fill(/^Zdroj/, "Nový zdroj");
  fireEvent.click(dialog.getByRole("button", { name: /^Období/ }));
  for (const date of ["2026-12-01", "2026-12-31"])
    fireEvent.click(
      mustExist(document.querySelector<HTMLButtonElement>(`button[data-date="${date}"]`)),
    );
  fireEvent.click(screen.getByRole("button", { name: "Použít období" }));
  fireEvent.click(dialog.getByRole("button", { name: "Uložit" }));
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(await mustExist(writes[0]).json()).toMatchObject({
    institution_id: "school",
    owner_user_id: version ? "other" : "staff",
    document_id: version ? "document" : null,
    title: "Nový řád",
    document_type: "Řád",
    version_label: "2",
    source_reference: "Nový zdroj",
    valid_from: "2026-12-01",
    valid_to: "2027-01-01",
  });
});
