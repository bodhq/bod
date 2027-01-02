import type { User } from "@core/auth/api";

import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import "@modules/classbook/i18n";
import { AbsenceNoticeForm } from "@modules/classbook/notices/components/AbsenceNoticeForm";
import "@modules/school/i18n";
import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { mountWorkspace } from "../../fixtures/workspace";
import { mustExist } from "../../must-exist";
import { chooseOption } from "../../render";

const original = apiClient.getConfig().baseUrl;
afterEach(() => {
  cleanup();
  useAuthStore.setState({ user: null });
  apiClient.setConfig({ baseUrl: original });
  vi.unstubAllGlobals();
});

function login(id: string, role = "student", allowed = true) {
  useAuthStore.getState().setUser({
    id,
    person_id: "person-" + id,
    active_role: role,
    permissions: allowed ? ["classbook.read", "attendance.request"] : ["classbook.read"],
  } as User);
}

function open(student = "", fail = false) {
  const writes: Request[] = [];
  vi.stubGlobal("fetch", async (req: Request) => {
    if (req.url.endsWith("/my-children"))
      return Response.json([
        { student_id: "a", name: "Anna" },
        { student_id: "b", name: "Boris" },
      ]);
    if (!req.url.endsWith("/absence-notices")) return Response.json({});
    writes.push(req.clone());
    if (fail && writes.length === 1) throw new TypeError("offline");
    const { student_id } = await req.json();
    return Response.json({ id: "notice", student_id });
  });
  const created = vi.fn();
  const close = vi.fn();
  const editor = (id: string) => (
    <AbsenceNoticeForm studentId={id} onCreated={created} onClose={close} />
  );
  const view = mountWorkspace(editor(student));
  const reason = screen.getByRole("textbox");
  const submit = screen.getByRole("button", { name: "Odeslat oznámení" });
  expect(submit).toBeDisabled();
  fireEvent.change(reason, { target: { value: "  Vyšetření  " } });
  return {
    writes,
    created,
    submit,
    reason,
    switchChild: (id: string) => view.rerender(editor(id)),
  };
}

it("retries a lost reply using the original notice and command ID", async () => {
  login("me");
  const { writes, created, submit, reason } = open("", true);
  fireEvent.click(submit);
  const retry = await screen.findByRole("button", { name: "Ověřit odeslání" });
  expect(reason).toBeDisabled();
  expect(created).not.toHaveBeenCalled();
  fireEvent.click(retry);
  await waitFor(() => expect(created).toHaveBeenCalledWith("notice", "person-me"));
  expect(writes).toHaveLength(2);
  const body = await mustExist(writes[0]).json();
  expect(body).toMatchObject({
    command_id: expect.any(String),
    student_id: "person-me",
    reason: "Vyšetření",
  });
  expect(await mustExist(writes[1]).json()).toEqual(body);
});

it.each([
  "picker",
  "route",
])("requires a fresh reason when switching children via %s", async (source) => {
  login("parent", "parent");
  const { submit, switchChild, created } = open("a");
  await waitFor(() => expect(submit).toBeEnabled());
  if (source === "route") switchChild("b");
  else await chooseOption(screen.getByRole("combobox", { name: "Dítě" }), "Boris");
  const reason = screen.getByRole("textbox");
  expect(reason).toHaveValue("");
  fireEvent.change(reason, { target: { value: "Turnaj" } });
  const next = screen.getByRole("button", { name: "Odeslat oznámení" });
  await waitFor(() => expect(next).toBeEnabled());
  fireEvent.click(next);
  await waitFor(() => expect(created).toHaveBeenCalledWith("notice", "b"));
});

it("does not display another account's draft after switching to a read-only user", () => {
  login("first");
  const { writes } = open();
  act(() => login("second", "student", false));
  expect(screen.getByRole("button", { name: "Odeslat oznámení" })).toBeDisabled();
  expect(screen.getByRole("textbox")).toHaveValue("");
  expect(writes).toHaveLength(0);
});
