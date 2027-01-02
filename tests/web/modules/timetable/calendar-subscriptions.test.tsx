import type { User } from "@core/auth/api";

import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import { CalendarSubscriptionAction } from "@modules/timetable/exports/components/CalendarSubscriptions";
import "@modules/timetable/i18n";
import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { mountWorkspace } from "../../fixtures/workspace";
import { mustExist } from "../../must-exist";

const original = apiClient.getConfig().baseUrl;
const clipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");
afterEach(() => {
  cleanup();
  useAuthStore.setState({ user: null });
  vi.unstubAllGlobals();
  if (clipboard) Object.defineProperty(navigator, "clipboard", clipboard);
  else Reflect.deleteProperty(navigator, "clipboard");
  apiClient.setConfig({ baseUrl: original });
});

function login(id: string) {
  useAuthStore.getState().setSessionUser({
    id,
    active_role: "parent",
    permissions: ["timetable.read", "profile.self.read"],
  } as User);
}

const subscription = {
  id: "first",
  role_code: "parent",
  student_id: "a",
  created_at: "2026-09-10T12:00:00Z",
  revoked_at: null,
};
const secret = "https://example.test/first.ics";

async function open() {
  login("parent-a");
  const writes: Request[] = [];
  let active = false;
  vi.stubGlobal("fetch", async (req: Request) => {
    if (req.method === "GET")
      return Response.json([
        ...(active ? [subscription] : []),
        { ...subscription, id: "other", student_id: "b" },
        { ...subscription, id: "removed", revoked_at: subscription.created_at },
        { ...subscription, id: "staff", role_code: "teacher" },
      ]);
    writes.push(req.clone());
    active = req.method === "POST";
    return active
      ? Response.json({ ...subscription, url: secret })
      : new Response(null, { status: 204 });
  });
  const view = mountWorkspace(<CalendarSubscriptionAction studentId="a" name="Anna" />);
  fireEvent.click(screen.getByRole("button", { name: "Odběr kalendáře" }));
  await screen.findByText("Zatím nemáte aktivní odběr.");
  fireEvent.click(screen.getByRole("button", { name: "Vytvořit odběr" }));
  expect(await screen.findByDisplayValue(secret)).toHaveAttribute("type", "password");
  expect(await mustExist(writes[0]).json()).toEqual({ student_id: "a" });
  return { view, writes };
}

it("clears the private calendar address on account change even for the same child", async () => {
  await open();
  act(() => login("parent-b"));
  expect(screen.queryByDisplayValue(secret)).toBeNull();
});

it("clears a failed clipboard status on retry and hides the URL on changing children", async () => {
  const writeText = vi.fn().mockRejectedValueOnce(new Error("denied")).mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  const { view } = await open();
  const copy = screen.getByRole("button", { name: "Zkopírovat adresu" });
  fireEvent.click(copy);
  const failure = await screen.findByText("Adresu se nepodařilo zkopírovat.");
  fireEvent.click(copy);
  await screen.findByText("Adresa zkopírována");
  expect(failure).not.toBeInTheDocument();
  expect(writeText).toHaveBeenLastCalledWith(secret);
  view.rerender(<CalendarSubscriptionAction studentId="b" name="Petr" />);
  expect(screen.queryByDisplayValue(secret)).toBeNull();
});

it("revokes only the visible active subscription after confirmation", async () => {
  const { writes } = await open();
  const button = { name: "Zrušit odběr" };
  fireEvent.click(await screen.findByRole("button", button));
  expect(writes).toHaveLength(1);
  fireEvent.click(mustExist(screen.getAllByRole("button", button).at(-1)));
  await waitFor(() => expect(writes).toHaveLength(2));
  expect(mustExist(writes[1]).method).toBe("DELETE");
  expect(mustExist(writes[1]).url).toMatch(/calendar-subscriptions\/first$/);
  await screen.findByText("Zatím nemáte aktivní odběr.");
  expect(screen.queryByDisplayValue(secret)).toBeNull();
});

it("ignores an outstanding revocation after switching children", async () => {
  const { view, writes } = await open();
  const button = { name: "Zrušit odběr" };
  fireEvent.click(await screen.findByRole("button", button));
  const confirm = mustExist(screen.getAllByRole("button", button).at(-1));
  view.rerender(<CalendarSubscriptionAction studentId="b" name="Petr" />);
  await act(async () => {
    fireEvent.click(confirm);
  });
  expect(writes).toHaveLength(1);
});
