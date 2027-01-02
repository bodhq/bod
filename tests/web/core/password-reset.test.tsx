import { apiClient } from "@core/api/client";
import { PasswordResetView } from "@core/auth/views/PasswordResetView";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { mustExist } from "../must-exist";
import { render } from "../render";

const original = apiClient.getConfig().baseUrl;
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  apiClient.setConfig({ baseUrl: original });
});

const token = "x".repeat(55);
const password = "Synthetic-secret-123";

const field = (name: string) => document.querySelector<HTMLInputElement>(`input[name="${name}"]`);

const type = (name: string, value: string) =>
  fireEvent.change(mustExist(field(name)), { target: { value } });

const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

function setup(activation = false) {
  const calls: Request[] = [];
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  vi.stubGlobal("fetch", async (request: Request) => {
    calls.push(request.clone());
    if (request.url.endsWith("/password-reset/requests"))
      return Response.json({ status: "accepted" }, { status: 202 });
    return new Response(null, { status: 204 });
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <PasswordResetView activation={activation} />
    </QueryClientProvider>,
  );
  return calls;
}

it("preserves the email across steps but clears the abandoned code", () => {
  const calls = setup();
  type("email", "student@example.test");
  click("Už mám kód");
  type("token", token);
  click("Zpět k e-mailu");
  expect(field("email")).toHaveValue("student@example.test");
  click("Už mám kód");
  expect(field("token")).toHaveValue("");
  expect(calls).toHaveLength(0);
});

it.each([
  "123456",
  "r".repeat(18),
])("submits a reset only with matching passwords and the selected factor %s", async (factor) => {
  const calls = setup();
  type("email", "student@example.test");
  click("Odeslat žádost o obnovu");
  await screen.findByRole("button", { name: "Pokračovat k heslu" });
  expect(await mustExist(calls[0]).json()).toEqual({ email: "student@example.test" });
  type("token", token);
  type("factor", factor);
  click("Pokračovat k heslu");
  await screen.findByRole("button", { name: "Zpět ke kódu" });
  type("password", password);
  click("Zpět ke kódu");
  expect(field("token")).toHaveValue(token);
  expect(field("factor")).toHaveValue(factor);
  click("Pokračovat k heslu");
  await screen.findByRole("button", { name: "Nastavit nové heslo" });
  expect(field("password")).toHaveValue("");
  expect(calls).toHaveLength(1);
  type("password", password);
  type("confirm", password);
  click("Nastavit nové heslo");
  await waitFor(() => expect(field("password")).toBeNull());
  expect(calls).toHaveLength(2);
  expect(mustExist(calls[1]).url).toMatch(/password-reset\/complete$/);
  expect(await mustExist(calls[1]).json()).toEqual({
    token,
    new_password: password,
    ...(factor.length === 6 ? { otp: factor } : { recovery_code: factor }),
  });
});

it("does not submit a mismatched activation or send a second factor to activation", async () => {
  const calls = setup(true);
  expect(field("factor")).toBeNull();
  type("token", token);
  type("password", password);
  type("confirm", "other");
  click("Aktivovat účet");
  await waitFor(() => expect(field("confirm")).toHaveAttribute("aria-invalid", "true"));
  expect(calls).toHaveLength(0);
  type("confirm", password);
  click("Aktivovat účet");
  await waitFor(() => expect(field("password")).toBeNull());
  expect(mustExist(calls[0]).url).toMatch(/activation\/complete$/);
  expect(await mustExist(calls[0]).json()).toEqual({ token, new_password: password });
});
