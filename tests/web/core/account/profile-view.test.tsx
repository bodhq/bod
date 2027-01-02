import type { User } from "@core/auth/api";

import ProfileView from "@core/account/views/ProfileView";
import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { mustExist } from "../../must-exist";
import { render } from "../../render";

const original = apiClient.getConfig().baseUrl;
afterEach(() => {
  cleanup();
  useAuthStore.setState({ user: null });
  apiClient.setConfig({ baseUrl: original });
  vi.unstubAllGlobals();
});

const account = {
  id: "staff",
  username: "test.user",
  first_name: "Eva",
  last_name: "Malá",
  permissions: [],
  roles: ["teacher"],
  active_role: "teacher",
  locale: "cs",
  email: "eva@example.org",
  phone: "123456789",
} as unknown as User;

function setup(user = account) {
  const writes: Request[] = [];
  apiClient.setConfig({ baseUrl: "http://api:8000" });
  useAuthStore.getState().setSessionUser(user);
  vi.stubGlobal("fetch", async (req: Request) => {
    if (req.method === "PATCH") {
      writes.push(req.clone());
      return Response.json({ ...useAuthStore.getState().user, ...(await req.json()) });
    }
    return Response.json(user);
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ConfirmProvider>
        <ProfileView />
      </ConfirmProvider>
    </QueryClientProvider>,
  );
  return writes;
}

const input = (name: string) => screen.getByRole<HTMLInputElement>("textbox", { name });
const save = () => fireEvent.click(screen.getByRole("button", { name: "Uložit změny" }));

it("saves only edited fields after a background phone change", async () => {
  const writes = setup();
  fireEvent.change(input("Zobrazované jméno"), { target: { value: "  Eva  " } });
  act(() => useAuthStore.getState().setUser({ ...account, phone: "222333444" }));
  save();
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(await mustExist(writes[0]).json()).toEqual({ display_name: "Eva" });
  await waitFor(() => expect(input("Telefon")).toHaveValue("222333444"));
});

it("clears an editable address without writing the school identity", async () => {
  const writes = setup({
    ...account,
    profile_sources: {
      editable_fields: ["email"],
      school_first_name: "Eva",
      school_last_name: "Malá",
      login_email_verified: true,
    },
  } as User);
  expect(input("Jméno").readOnly).toBe(true);
  expect(input("Příjmení").readOnly).toBe(true);
  fireEvent.change(input("E-mail"), { target: { value: "" } });
  save();
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(await mustExist(writes[0]).json()).toEqual({ email: null });
});

it("rejects a non-image before opening the crop dialog", async () => {
  const writes = setup();
  const field = mustExist(document.querySelector<HTMLInputElement>("input[type=file]"));
  fireEvent.change(field, {
    target: { files: [new File(["file"], "test.pdf", { type: "application/pdf" })] },
  });
  await screen.findByText(/Vyberte obrázek/);
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(writes).toHaveLength(0);
});
