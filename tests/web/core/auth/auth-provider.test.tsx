import type { User } from "@core/auth/api";

import { getMe } from "@core/auth/api";
import { AuthProvider } from "@core/auth/components/AuthProvider";
import { useAuthStore } from "@core/auth/store";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { render } from "../../render";

const { replace } = vi.hoisted(() => ({ replace: vi.fn() }));
const router = { replace };
vi.mock("@core/routing", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@core/routing")>()),
  useRouter: () => router,
  usePathname: () => "/app",
}));
vi.mock("@core/auth/api", () => ({ getMe: vi.fn() }));

let queryClient: QueryClient;

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
);

const user = { id: "student", username: "student", must_change_password: false } as User;

beforeEach(() => {
  vi.clearAllMocks();
  queryClient = new QueryClient();
  useAuthStore.getState().setUser(user);
});
afterEach(cleanup);

describe("browser session bootstrap and renewal", () => {
  it("renews the session even when the browser already has a confirmed user", async () => {
    vi.mocked(getMe).mockResolvedValue(user);
    render(<AuthProvider>Protected content</AuthProvider>, { wrapper });
    await waitFor(() => expect(getMe).toHaveBeenCalledWith({ signal: expect.any(AbortSignal) }));
    expect(useAuthStore.getState().user).toEqual(user);
  });

  it("redirects if the previously confirmed cookie expired", async () => {
    vi.mocked(getMe).mockRejectedValue(
      Object.assign(new Error("expired"), {
        code: "AUTH_UNAUTHENTICATED",
      }),
    );
    render(<AuthProvider>Protected content</AuthProvider>, { wrapper });
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/login?error=unauthorized"));
    expect(useAuthStore.getState().user).toBeNull();
  });
});

it("does not restore the user when renewal completes after logout", async () => {
  let finish: (user: User) => void = () => {
    throw new Error("Renewal did not start");
  };
  vi.mocked(getMe).mockReturnValue(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  render(<AuthProvider>Protected content</AuthProvider>, { wrapper });
  await waitFor(() => expect(getMe).toHaveBeenCalled());
  await act(async () => {
    useAuthStore.getState().setSessionUser(null);
    finish(user);
  });
  expect(useAuthStore.getState().user).toBeNull();
});

it("does not let an old unauthorized response log out a new account", async () => {
  let fail: (error: Error) => void = () => {
    throw new Error("Renewal did not start");
  };
  vi.mocked(getMe).mockReturnValue(
    new Promise((_resolve, reject) => {
      fail = reject;
    }),
  );
  render(<AuthProvider>Protected content</AuthProvider>, { wrapper });
  const next = { ...user, id: "next-account" };
  await act(async () => {
    useAuthStore.getState().setUser(next);
    fail(Object.assign(new Error("expired"), { code: "AUTH_UNAUTHENTICATED" }));
  });
  expect(useAuthStore.getState().user).toEqual(next);
  expect(replace).not.toHaveBeenCalled();
});

function Draft() {
  const [value, setValue] = useState("");
  return (
    <input aria-label="Draft" value={value} onChange={(event) => setValue(event.target.value)} />
  );
}

it.each([
  "role",
  "account",
  "new session",
])("resets screen-local state when %s changes", async (change) => {
  vi.mocked(getMe).mockReturnValue(new Promise(() => {}));
  const screen = render(
    <AuthProvider>
      <Draft />
    </AuthProvider>,
    { wrapper },
  );
  const input = screen.getByRole("textbox", { name: "Draft" });
  fireEvent.change(input, { target: { value: "previous session draft" } });
  act(() => {
    const store = useAuthStore.getState();
    if (change === "new session") store.setSessionUser(user);
    else
      store.setUser(
        change === "role" ? { ...user, active_role: "teacher" } : { ...user, id: "other" },
      );
  });
  expect(screen.getByRole("textbox", { name: "Draft" })).toHaveValue("");
});

it("keeps the current draft when the same actor's profile refreshes", () => {
  vi.mocked(getMe).mockReturnValue(new Promise(() => {}));
  const screen = render(
    <AuthProvider>
      <Draft />
    </AuthProvider>,
    { wrapper },
  );
  fireEvent.change(screen.getByRole("textbox", { name: "Draft" }), {
    target: { value: "unsaved" },
  });
  act(() => useAuthStore.getState().setUser({ ...user, display_name: "Updated profile" }));
  expect(screen.getByRole("textbox", { name: "Draft" })).toHaveValue("unsaved");
});

it("keeps a draft on return but clears it and cached data after permission loss", async () => {
  const editor = { ...user, permissions: ["school.manage"] } as User;
  const reader = { ...editor, permissions: [] };
  vi.mocked(getMe)
    .mockResolvedValueOnce(editor)
    .mockResolvedValueOnce(editor)
    .mockResolvedValueOnce(reader);
  const screen = render(
    <AuthProvider>
      <Draft />
    </AuthProvider>,
    { wrapper },
  );
  await waitFor(() => expect(useAuthStore.getState().user).toBe(editor));
  queryClient.setQueryData(["private"], "old");
  const input = () => screen.getByRole("textbox", { name: "Draft" });
  fireEvent.change(input(), { target: { value: "unfinished" } });
  await act(async () => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
  expect(getMe).toHaveBeenCalledTimes(2);
  expect(input()).toHaveValue("unfinished");
  expect(queryClient.getQueryData(["private"])).toBe("old");
  fireEvent(window, new PageTransitionEvent("pageshow", { persisted: true }));
  await waitFor(() => expect(useAuthStore.getState().user).toBe(reader));
  expect(input()).toHaveValue("");
  expect(queryClient.getQueryData(["private"])).toBeUndefined();
});

it("checks again after a return during renewal and ignores events after unmount", async () => {
  let finish!: (user: User) => void;
  const other = { ...user, id: "another" };
  vi.mocked(getMe)
    .mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    )
    .mockResolvedValueOnce(other);
  const screen = render(
    <AuthProvider>
      <Draft />
    </AuthProvider>,
    { wrapper },
  );
  fireEvent(document, new Event("visibilitychange"));
  fireEvent(document, new Event("visibilitychange"));
  await act(async () => finish(user));
  await waitFor(() => expect(useAuthStore.getState().user).toBe(other));
  screen.unmount();
  fireEvent(document, new Event("visibilitychange"));
  expect(getMe).toHaveBeenCalledTimes(2);
});

describe("access changes while the page stays open", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });
  const minute = () =>
    act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
  async function openEditor() {
    const editor = { ...user, permissions: ["school.manage"] } as User;
    vi.mocked(getMe).mockReset().mockResolvedValue(editor);
    const screen = render(
      <AuthProvider>
        <Draft />
      </AuthProvider>,
      { wrapper },
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(useAuthStore.getState().user).toBe(editor);
    queryClient.setQueryData(["private"], "old");
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "unfinished" } });
    return screen;
  }

  it("preserves drafts through a network failure and clears them after permission loss", async () => {
    const screen = await openEditor();
    vi.mocked(getMe).mockRejectedValueOnce(new TypeError("offline"));
    await minute();
    expect(getMe).toHaveBeenLastCalledWith({
      signal: expect.any(AbortSignal),
      headers: { "X-Session-Refresh": "skip" },
    });
    expect(screen.getByRole("textbox")).toHaveValue("unfinished");
    expect(queryClient.getQueryData(["private"])).toBe("old");
    await minute();
    expect(screen.getByRole("textbox")).toHaveValue("unfinished");
    vi.mocked(getMe).mockResolvedValueOnce({ ...user, permissions: [] });
    await minute();
    expect(screen.getByRole("textbox")).toHaveValue("");
    expect(queryClient.getQueryData(["private"])).toBeUndefined();
    screen.unmount();
    await minute();
    expect(getMe).toHaveBeenCalledTimes(4);
  });

  it("skips hidden pages and resumes after the normal return check", async () => {
    const screen = await openEditor();
    const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    await minute();
    expect(getMe).toHaveBeenCalledTimes(1);
    visibility.mockReturnValue("visible");
    await act(async () => {
      fireEvent(document, new Event("visibilitychange"));
    });
    expect(getMe).toHaveBeenLastCalledWith({ signal: expect.any(AbortSignal) });
    await minute();
    expect(getMe).toHaveBeenCalledTimes(3);
    expect(screen.getByRole("textbox")).toHaveValue("unfinished");
  });
});
