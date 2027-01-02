import { methodsApi } from "@core/auth/methods-api";
import LoginView from "@core/auth/views/LoginView";
import { BrowserRouter } from "@core/routing";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const loginAsync = vi.fn();
vi.mock("@core/auth/hooks/useAuth", () => ({ useAuth: () => ({ loginAsync, isPending: false }) }));
vi.mock("@core/auth/hooks/useSessionCheck", () => ({ useSessionCheck: () => ({ user: null }) }));
vi.mock("@core/auth/hooks/useLoginMethods", () => ({
  useLoginMethods: () => ({ passkey: true, available: true }),
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function renderLogin() {
  render(
    <BrowserRouter>
      <QueryClientProvider client={new QueryClient()}>
        <LoginView />
      </QueryClientProvider>
    </BrowserRouter>,
  );
}

it("links errors to each credential and updates them while typing", async () => {
  renderLogin();
  const username = screen.getByLabelText("Uživatelské jméno");
  const password = screen.getByLabelText("Heslo");
  expect(username).toHaveAttribute("autocomplete", "username webauthn");
  fireEvent.click(screen.getByRole("button", { name: "Přihlásit se" }));
  await waitFor(() => expect(username).toHaveFocus());
  expect(username).toHaveAccessibleDescription("Zadejte uživatelské jméno.");
  expect(password).toHaveAccessibleDescription("Zadejte heslo.");
  fireEvent.change(username, { target: { value: "x" } });
  await waitFor(() => expect(username).toHaveAccessibleDescription(/3 až 64 znaků/));
  fireEvent.change(username, { target: { value: "student" } });
  await waitFor(() => expect(username).toHaveAttribute("aria-invalid", "false"));
  expect(username).not.toHaveAttribute("aria-describedby");
  expect(password).toHaveAttribute("aria-invalid", "true");
  expect(loginAsync).not.toHaveBeenCalled();
});

it("explains an empty device request and allows returning to password sign-in", async () => {
  renderLogin();
  fireEvent.click(screen.getByRole("button", { name: "Jiné přihlášené zařízení" }));
  fireEvent.click(screen.getByRole("button", { name: "Zobrazit kód" }));
  const username = screen.getByLabelText("Uživatelské jméno");
  expect(username).toHaveFocus();
  expect(username).toHaveAccessibleDescription("Zadejte uživatelské jméno.");
  fireEvent.click(screen.getByRole("button", { name: "Zpět k přihlašovacím údajům" }));
  expect(screen.getByLabelText("Heslo")).toHaveAttribute("type", "password");
  expect(screen.getByLabelText("Uživatelské jméno")).toHaveAttribute("aria-invalid", "false");
});

function requestDeviceLogin() {
  vi.spyOn(methodsApi, "device").mockResolvedValue({
    code: "BCDE2345FG",
    ticket: "request-ticket",
    expires_in: 180,
  });
  const verify = vi.spyOn(methodsApi, "verifyDevice").mockResolvedValue({
    ticket: "grant-ticket",
    factor_required: true,
  });
  renderLogin();
  fireEvent.click(screen.getByRole("button", { name: "Jiné přihlášené zařízení" }));
  fireEvent.change(screen.getByLabelText("Uživatelské jméno"), { target: { value: "teacher" } });
  fireEvent.click(screen.getByRole("button", { name: "Zobrazit kód" }));
  return verify;
}

it("redeems the private ticket only once after device approval", async () => {
  const status = vi.spyOn(methodsApi, "deviceApproved").mockResolvedValue(true);
  const verify = requestDeviceLogin();
  await waitFor(() => expect(verify).toHaveBeenCalledTimes(1));
  expect(status).toHaveBeenCalledWith("request-ticket", expect.any(AbortSignal));
  expect(verify).toHaveBeenCalledWith("request-ticket");
});

it("keeps manual confirmation available when status cannot be checked", async () => {
  vi.spyOn(methodsApi, "deviceApproved").mockRejectedValue(new Error("offline"));
  const verify = requestDeviceLogin();
  const confirm = await screen.findByRole("button", { name: "Přihlášení jsem potvrdil/a" });
  expect(verify).not.toHaveBeenCalled();
  fireEvent.click(confirm);
  await waitFor(() => expect(verify).toHaveBeenCalledTimes(1));
});
