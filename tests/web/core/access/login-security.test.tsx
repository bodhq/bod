import type { UserRead } from "@bod/api-client";
import type { User } from "@core/auth/api";
import type { ReactNode } from "react";

import { useLoginPolicy, useRecoverAccess } from "@core/access/hooks/useLoginSecurity";
import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { mustExist } from "../../must-exist";

vi.mock("@core/ui/feedback/toast", () => ({ toast: { success: vi.fn() } }));
const original = apiClient.getConfig().baseUrl;
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  apiClient.setConfig({ baseUrl: original });
  useAuthStore.setState({ user: null });
});

function admin(mfa = true, conflict = false) {
  const calls: Request[] = [];
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  useAuthStore.setState({
    user: { id: "staff", permissions: ["profile.self.read", "profile.self.update"] } as User,
  });
  vi.stubGlobal("fetch", async (req: Request) => {
    const path = new URL(req.url).pathname;
    if (path.endsWith("/auth/mfa")) return Response.json({ enabled: mfa });
    if (req.method === "GET")
      return Response.json({
        revision: calls.length ? "changed" : "original",
        email: true,
        passkey: true,
        passkey_alone: true,
        device: false,
        school: false,
      });
    calls.push(req.clone());
    if (conflict) return Response.json({}, { status: 409 });
    const data = await req.json();
    return Response.json({ ...data.policy, revision: "saved" });
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  function wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  }
  return { wrapper, calls };
}

it.each([
  true,
  false,
])("clears dependent passkey settings and handles revision conflicts (%s)", async (conflict) => {
  const { wrapper, calls } = admin(true, conflict);
  const close = vi.fn();
  const { result } = renderHook(() => useLoginPolicy("teacher", close), { wrapper });
  await waitFor(() => expect(result.current.policy?.revision).toBe("original"));
  act(() => {
    result.current.change("passkey", false);
    result.current.verification.setPassword("synthetic");
    result.current.verification.setFactor("1");
  });
  expect(result.current.policy?.passkey_alone).toBe(false);
  act(() => result.current.submit());
  expect(calls).toHaveLength(0);
  act(() => result.current.verification.setFactor("123456"));
  await waitFor(() => expect(result.current.valid).toBe(true));
  act(() => result.current.submit());
  await waitFor(() =>
    expect(result.current.policy?.revision === "changed" || close.mock.calls.length > 0).toBe(true),
  );
  expect(calls).toHaveLength(1);
  expect(mustExist(calls[0]).url).toMatch(/methods\/policy\/teacher$/);
  expect(await mustExist(calls[0]).json()).toMatchObject({
    otp: "123456",
    policy: { revision: "original", passkey: false, passkey_alone: false },
  });
  if (conflict) {
    expect(result.current.verification.password).toBe("");
    expect(result.current.verification.factor).toBe("");
    expect(result.current.valid).toBe(false);
    expect(result.current.policy?.passkey).toBe(true);
    expect(close).not.toHaveBeenCalled();
  } else {
    expect(result.current.current.data?.revision).toBe("saved");
    expect(close).toHaveBeenCalledOnce();
  }
});

it.each([
  true,
  false,
])("requires the exact username and an enrolled second factor for recovery (%s)", async (mfa) => {
  const { wrapper, calls } = admin(mfa);
  const account = { id: "recipient", username: "jana" } as UserRead;
  const { result } = renderHook(() => useRecoverAccess(account), { wrapper });
  await waitFor(() => expect(result.current.verification.status.isSuccess).toBe(true));
  act(() => {
    result.current.setUsername("jan");
    result.current.verification.setPassword("synthetic");
    result.current.verification.setFactor("123456");
  });
  act(() => result.current.submit());
  expect(calls).toHaveLength(0);
  act(() => result.current.setUsername("jana"));
  expect(result.current.valid).toBe(mfa);
  act(() => result.current.submit());
  if (mfa) {
    await waitFor(() => expect(result.current.recover.isSuccess).toBe(true));
    expect(mustExist(calls[0]).url).toMatch(/methods\/recovery\/recipient$/);
    expect(await mustExist(calls[0]).json()).toMatchObject({
      confirmed_username: "jana",
      otp: "123456",
    });
    expect(result.current.verification.password).toBe("");
    expect(result.current.verification.factor).toBe("");
    expect(result.current.valid).toBe(false);
  }
  expect(calls).toHaveLength(mfa ? 1 : 0);
});
