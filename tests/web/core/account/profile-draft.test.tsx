import type { User } from "@core/auth/api";
import type { ReactNode } from "react";

import { useProfileSettings } from "@core/account/hooks/useProfileSettings";
import { useAuthStore } from "@core/auth/store";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("@core/routing", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@core/routing")>()),
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
}));
const user = {
  id: "teacher",
  active_role: "teacher",
  first_name: "Eliáš",
  permissions: [],
} as unknown as User;

function setup() {
  const client = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return renderHook(() => useProfileSettings(), { wrapper });
}

beforeEach(() => useAuthStore.getState().setSessionUser(user));
afterEach(cleanup);
it("does not replace an unsaved field when the same account refreshes in the background", () => {
  const { result } = setup();
  act(() => result.current.setField("first_name", "Rozepsané jméno"));
  act(() => useAuthStore.getState().setUser({ ...user, phone: "123456789" }));
  expect(result.current.values.first_name).toBe("Rozepsané jméno");
});
it("starts with the new account's values when account identity changes", () => {
  const { result } = setup();
  act(() => result.current.setField("first_name", "Rozepsané jméno"));
  act(() => useAuthStore.getState().setSessionUser({ ...user, id: "other", first_name: "Filip" }));
  expect(result.current.values.first_name).toBe("Filip");
});

it("follows refreshed fields after undoing an edit", () => {
  const { result } = setup();
  act(() => result.current.setField("first_name", "Petr"));
  act(() => result.current.setField("first_name", "Eliáš"));
  expect(result.current.dirty).toBe(false);
  act(() => useAuthStore.getState().setUser({ ...user, first_name: "Jan" }));
  expect(result.current.values.first_name).toBe("Jan");
});

it("clears the pending changes on a new login with the same account", () => {
  const { result } = setup();
  act(() => result.current.setField("email", "draft@example.org"));
  act(() => useAuthStore.getState().setSessionUser(user));
  expect(result.current.values.email).toBe("");
  expect(result.current.dirty).toBe(false);
});
