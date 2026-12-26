import type { User } from "@core/auth/api";
import type { ReactNode } from "react";

import { useMfaStatus } from "@core/account/hooks/useMfaSettings";
import { identityApi } from "@core/auth/identity-api";
import { useAuthStore } from "@core/auth/store";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
  cleanup();
  useAuthStore.getState().setSessionUser(null);
  vi.restoreAllMocks();
});

const read = "profile.self.read";
const update = "profile.self.update";

it.each([
  { permissions: [], required: true, active: false, enroll: true, manage: false },
  { permissions: [read], required: true, active: false, enroll: true, manage: false },
  { permissions: [], required: true, active: true, enroll: false, manage: false },
  { permissions: [read], required: false, active: false, enroll: false, manage: false },
  { permissions: [read, update], required: false, active: false, enroll: true, manage: true },
])("separates enrollment and management for %o", async ({
  permissions,
  required,
  active,
  enroll,
  manage,
}) => {
  vi.spyOn(identityApi, "status").mockResolvedValue({
    enabled: active,
    remaining_recovery_codes: 0,
  });
  const { result } = setup(permissions, required, false);
  await waitFor(() => expect(result.current.status.isSuccess).toBe(true));
  expect(result.current.canEnroll).toBe(enroll);
  expect(result.current.canManage).toBe(manage);
});

it.each([true, false])("does not fetch MFA without access when password change is %s", (change) => {
  const status = vi.spyOn(identityApi, "status");
  const { result } = setup([], change, change);
  expect(result.current.canEnroll).toBe(false);
  expect(status).not.toHaveBeenCalled();
});

function setup(permissions: string[], required: boolean, change: boolean) {
  useAuthStore.getState().setSessionUser({
    id: "test",
    permissions,
    mfa_setup_required: required,
    must_change_password: change,
  } as User);
  const client = new QueryClient();
  return renderHook(() => useMfaStatus(), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
}
