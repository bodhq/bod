import type { User } from "@core/auth/api";

import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import "@modules/assignments/i18n";
import { ClosedDraft, StudentWork } from "@modules/assignments/submissions/components/StudentWork";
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

function work({ conflict = false, closed = false, attached = false } = {}) {
  const close = vi.fn();
  const writes: Request[] = [];
  let draft = {
    revision: "r1",
    updated_at: "2026-10-12T10:00:00Z",
    text: "Koncept",
    file_ids: attached ? ["file"] : [],
  };
  const student: User = {
    id: "p",
    username: "student",
    active_role: "student",
    permissions: ["assignments.submit"],
    created_at: draft.updated_at,
    updated_at: draft.updated_at,
    is_active: true,
    must_change_password: false,
    display_name: null,
    first_name: null,
    last_name: null,
    phone: null,
    email: null,
  };
  useAuthStore.setState({ user: student });
  vi.stubGlobal("fetch", async (req: Request) => {
    if (req.method === "GET") return Response.json(draft);
    writes.push(req.clone());
    if (req.method === "PUT") {
      const body = await req.json();
      draft = { ...draft, revision: "r2", text: conflict ? "Jiné zařízení" : body.text };
      if (conflict) return Response.json({ error: { reason: "stale_revision" } }, { status: 409 });
      return Response.json(draft);
    }
    return Response.json({ id: "submission" });
  });
  mount(
    closed ? (
      <ClosedDraft assignmentId="task" />
    ) : (
      <StudentWork assignmentId="task" previous="Původní řešení" onClose={close} />
    ),
  );
  return { close, writes };
}

const button = (name: string) => screen.getByRole("button", { name });

it("distinguishes saving a version from submitting it", async () => {
  const { close, writes } = work();
  const field = await screen.findByDisplayValue("Koncept");
  const save = button("Uložit koncept");
  expect(save).toBeDisabled();
  fireEvent.change(field, { target: { value: "  " } });
  expect(button("Odevzdat řešení")).toBeDisabled();
  fireEvent.change(field, { target: { value: "Nové řešení" } });
  fireEvent.click(save);
  await waitFor(() => expect(writes).toHaveLength(1));
  await waitFor(() => expect(field).toBeEnabled());
  expect(save).toBeDisabled();
  expect(close).not.toHaveBeenCalled();
  expect(mustExist(writes[0]).method).toBe("PUT");
  expect(mustExist(writes[0]).url).toMatch(/assignments\/task\/draft$/);
  expect(await mustExist(writes[0]).json()).toMatchObject({
    text: "Nové řešení",
    expected_revision: "r1",
  });
  fireEvent.click(button("Odevzdat řešení"));
  await waitFor(() => expect(close).toHaveBeenCalledOnce());
  expect(writes).toHaveLength(2);
  expect(mustExist(writes[1]).url).toMatch(/assignments\/task\/submissions$/);
  expect(await mustExist(writes[1]).json()).toMatchObject({ text: "Nové řešení", file_ids: [] });
});

it("preserves local work until the pupil explicitly accepts the newer draft", async () => {
  const { writes } = work({ conflict: true });
  const field = await screen.findByDisplayValue("Koncept");
  fireEvent.change(field, { target: { value: "Lokální" } });
  fireEvent.click(button("Uložit koncept"));
  const reload = await screen.findByRole("button", { name: "Načíst uložený koncept" });
  expect(field).toHaveValue("Lokální");
  expect(button("Odevzdat řešení")).toBeDisabled();
  fireEvent.click(reload);
  const prompt = within(await screen.findByRole("dialog"));
  fireEvent.click(prompt.getByRole("button", { name: "Načíst uložený koncept" }));
  await waitFor(() => expect(field).toHaveValue("Jiné zařízení"));
  expect(writes).toHaveLength(1);
});

it("keeps a closed draft readable without a submission control", async () => {
  const { writes } = work({ closed: true });
  expect(await screen.findByText("Koncept")).toBeVisible();
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(screen.queryByText("Odevzdat řešení")).toBeNull();
  expect(writes).toEqual([]);
});

it("blocks submitting saved files after upload access is removed", async () => {
  const { writes } = work({ attached: true });
  await screen.findByText(/K odevzdání s přílohami/);
  expect(button("Odevzdat řešení")).toBeDisabled();
  expect(writes).toEqual([]);
});
