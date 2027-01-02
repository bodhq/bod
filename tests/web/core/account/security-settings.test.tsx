import type { User } from "@core/auth/api";
import type { ReactNode } from "react";

import "@application/i18n";
import { zPasswordChange } from "@bod/api-client/zod.gen";
import { useLinkedMethods } from "@core/account/hooks/useLinkedMethods";
import { useMfaSettings } from "@core/account/hooks/useMfaSettings";
import { useSecuritySettings } from "@core/account/hooks/useSecuritySettings";
import { MfaView } from "@core/account/views/MfaView";
import SecurityView from "@core/account/views/SecurityView";
import * as auth from "@core/auth/api";
import { identityApi } from "@core/auth/identity-api";
import { methodsApi } from "@core/auth/methods-api";
import { useAuthStore } from "@core/auth/store";
import { BrowserRouter } from "@core/routing";
import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { mustExist } from "../../must-exist";

let client: QueryClient;
const created_at = "2026-10-12T08:00:00Z";
const key = { id: "key", name: "Tablet", created_at, last_used_at: null };
const proof = { password: "example", otp: "123456" };
const agents = [
  "Macintosh Safari/17",
  "Windows Edg/1",
  "Android Chrome/120",
  "Linux Firefox/130",
  "iPhone FxiOS/1",
  null,
];

function wrapper({ children }: { children: ReactNode }) {
  return (
    <BrowserRouter>
      <QueryClientProvider client={client}>
        <ConfirmProvider>{children}</ConfirmProvider>
      </QueryClientProvider>
    </BrowserRouter>
  );
}

beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  useAuthStore.getState().setSessionUser({
    id: "owner",
    active_role: "teacher",
    permissions: ["profile.self.read", "profile.self.update"],
  } as User);
  vi.spyOn(identityApi, "status").mockResolvedValue({
    enabled: false,
    remaining_recovery_codes: 0,
  });
  vi.spyOn(methodsApi, "methods").mockResolvedValue({
    origin: location.origin,
    email: true,
    school: true,
  });
  vi.spyOn(methodsApi, "linked").mockResolvedValue({
    passkeys: [key],
    school: true,
    policy: { school: true, device: true, passkey: true, passkey_alone: false, email: false },
  });
  vi.spyOn(auth, "getSessions").mockResolvedValue(
    agents.map((user_agent, index) => ({
      id: String(index),
      user_agent,
      created_at,
      last_seen_at: created_at,
      expires_at: "2099-01-01T00:00:00Z",
      active_role_code: "teacher",
      ip_address: null,
      is_current: index === 0,
    })),
  );
});

afterEach(() => {
  cleanup();
  client.clear();
  vi.restoreAllMocks();
  useAuthStore.getState().setSessionUser(null);
  history.replaceState(null, "", "/");
});

it.each([
  false,
  true,
])("uses separate current and new password bounds (first login %s)", (first) => {
  const { user, setSessionUser } = useAuthStore.getState();
  setSessionUser({ ...mustExist(user), must_change_password: first });
  history.replaceState(null, "", "/app/settings/security?section=password");
  const { container } = render(<SecurityView />, { wrapper });
  for (const name of ["current_password", "new_password", "confirm_password"] as const) {
    const field = mustExist(container.querySelector<HTMLInputElement>(`input[name="${name}"]`));
    const schema = zPasswordChange.shape[name === "confirm_password" ? "new_password" : name];
    expect(field.maxLength).toBe(schema.maxLength);
    expect(field.minLength).toBe(schema.minLength);
  }
  expect(container).toHaveTextContent(
    `alespoň ${zPasswordChange.shape.new_password.minLength} znaků`,
  );
});

it.each(["methods", "devices", "password", "mfa"])("renders the %s settings", async (section) => {
  history.replaceState(null, "", "/app/settings/security?section=" + section);
  render(section === "mfa" ? <MfaView onEnrollment={vi.fn()} /> : <SecurityView />, { wrapper });
  await waitFor(() => expect(client.isFetching()).toBe(0));
  if (section === "methods") expect(document.body).toHaveTextContent(key.name);
  if (section === "devices") {
    for (const name of ["macOS", "Android", "iOS", "Windows", "Linux"])
      expect(document.body).toHaveTextContent(name);
  }
  if (section === "password" || section === "mfa") {
    expect(document.querySelectorAll("input[type=password]")).toHaveLength(
      section === "password" ? 3 : 1,
    );
  }
  expect(screen.queryByRole("alert")).toBeNull();
});

it.each([
  "remove",
  "approve",
  "unlink",
] as const)("sends proof and clears it after %s", async (kind) => {
  const remove = vi.spyOn(methodsApi, "removeKey").mockResolvedValue(undefined);
  const approve = vi.spyOn(methodsApi, "approve").mockResolvedValue(undefined);
  const unlink = vi.spyOn(methodsApi, "unlinkSchool").mockResolvedValue(undefined);
  const { result } = renderHook(() => useLinkedMethods(true), { wrapper });
  await waitFor(() => expect(result.current.linked.isSuccess).toBe(true));
  act(() => {
    result.current.setAction(kind === "remove" ? { kind, key } : { kind });
    result.current.setPassword(proof.password);
    result.current.setValue("abcde fghjk");
  });
  expect(result.current.valid).toBe(false);
  act(() => result.current.setFactor(proof.otp));
  expect(result.current.valid).toBe(true);
  await act(async () => {
    await result.current.save.mutateAsync();
  });
  if (kind === "remove") expect(remove).toHaveBeenCalledWith(key.id, proof);
  if (kind === "approve") expect(approve).toHaveBeenCalledWith("ABCDEFGHJK", proof);
  if (kind === "unlink") expect(unlink).toHaveBeenCalledWith(proof);
  expect(result.current).toMatchObject({ password: "", factor: "", value: "", action: null });
});

it.each([
  "AbortError",
  "InvalidStateError",
])("preserves the key name but clears proof on %s", async (name) => {
  vi.spyOn(methodsApi, "addKey").mockRejectedValue(new DOMException("private", name));
  const { result } = renderHook(() => useLinkedMethods(true), { wrapper });
  await waitFor(() => expect(result.current.linked.isSuccess).toBe(true));
  act(() => {
    result.current.setAction({ kind: "add" });
    result.current.setValue("Mobil");
    result.current.setPassword(proof.password);
    result.current.setFactor(proof.otp);
  });
  act(() => result.current.save.mutate());
  await waitFor(() => expect(result.current.save.isError).toBe(true));
  expect(result.current.message).toEqual(expect.any(String));
  expect(result.current.message).not.toContain("private");
  expect(result.current).toMatchObject({ password: "", factor: "", value: "Mobil" });
});

it.each(["back", "expired", "invalid"])("handles enrollment ending with %s", async (end) => {
  const confirm = vi.spyOn(identityApi, "confirm");
  vi.spyOn(identityApi, "enroll").mockResolvedValue({
    provisioning_uri:
      end === "invalid" ? "https://example.org" : "otpauth://totp/test?secret=EXAMPLE",
  });
  const { result } = renderHook(() => useMfaSettings(vi.fn()), { wrapper });
  await waitFor(() => expect(result.current.status.isSuccess).toBe(true));
  act(() => result.current.setPassword(proof.password));
  act(() => result.current.save.mutate());
  if (end === "invalid") {
    await waitFor(() => expect(result.current.save.isError).toBe(true));
  } else {
    await waitFor(() => expect(result.current.enrollment?.secret).toBe("EXAMPLE"));
    act(() => result.current.setFactor(proof.otp));
    if (end === "expired") {
      vi.spyOn(Date, "now").mockReturnValue(mustExist(result.current.enrollment).expires);
      await act(async () => {
        await result.current.save.mutateAsync();
      });
      expect(result.current.expired).toBe(true);
    } else act(() => result.current.back());
    expect(result.current).toMatchObject({ password: "", factor: "" });
  }
  expect(result.current.enrollment).toBeUndefined();
  expect(confirm).not.toHaveBeenCalled();
});

it("clears replacement codes after acknowledgement", async () => {
  vi.mocked(identityApi.status).mockResolvedValue({ enabled: true, remaining_recovery_codes: 1 });
  const rotate = vi.spyOn(identityApi, "rotate").mockResolvedValue({ codes: ["backup"] });
  const { result } = renderHook(() => useMfaSettings(vi.fn()), { wrapper });
  await waitFor(() => expect(result.current.enabled).toBe(true));
  act(() => {
    result.current.setPassword(proof.password);
    result.current.setFactor(proof.otp);
  });
  await act(async () => {
    await result.current.save.mutateAsync();
  });
  expect(rotate).toHaveBeenCalledWith(proof);
  expect(result.current.recovery).toEqual(["backup"]);
  await act(async () => {
    await result.current.finish();
  });
  expect(result.current.recovery).toBeUndefined();
});

it.each(["mismatch", "blank"])("flags both new password fields for %s", async (reason) => {
  const { result } = renderHook(() => useSecuritySettings(false), { wrapper });
  act(() => {
    result.current.setNewPassword("            ");
    result.current.setConfirmPassword(reason === "blank" ? "            " : "other");
  });
  act(() => result.current.changePassword.mutate());
  await waitFor(() => expect(result.current.passwordErrorFields).toEqual(["new", "confirmation"]));
  act(() => result.current.setNewPassword("updated"));
  expect(result.current.passwordError).toBeNull();
});
