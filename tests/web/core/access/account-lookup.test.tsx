import type { User } from "@core/auth/api";

import { ActiveAccountSearch } from "@core/access/components/ActiveAccountSearch";
import { apiClient } from "@core/api/client";
import { useAuthStore } from "@core/auth/store";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { mountWorkspace } from "../../fixtures/workspace";

afterEach(() => {
  cleanup();
  useAuthStore.setState({ user: null });
  apiClient.setConfig({ baseUrl: "" });
  vi.unstubAllGlobals();
});

it("requires management permission, skips composing Enter and discards results when the term changes", async () => {
  const requests: URL[] = [];
  vi.stubGlobal("fetch", async (request: Request) => {
    requests.push(new URL(request.url));
    return Response.json({
      items: [
        { id: "me", username: "anna.admin" },
        { id: "other", first_name: "Anna", last_name: "Malá", username: "anna.m" },
      ],
      total: 2,
    });
  });
  const select = vi.fn();
  const lookup = (
    <ActiveAccountSearch
      label="Účet"
      action="Přidat"
      empty="Nikdo"
      include={(row) => row.id !== "me"}
      onSelect={select}
    />
  );
  useAuthStore.setState({ user: { id: "me", permissions: [] } as User });
  const view = mountWorkspace(lookup);
  expect(screen.queryByRole("searchbox")).toBeNull();
  expect(requests).toHaveLength(0);
  view.unmount();
  useAuthStore.setState({ user: { id: "me", permissions: ["users.manage"] } as User });
  mountWorkspace(lookup);
  const input = screen.getByRole("searchbox");
  fireEvent.change(input, { target: { value: " Anna " } });
  fireEvent.keyDown(input, { key: "Enter", isComposing: true });
  expect(requests).toHaveLength(0);
  fireEvent.keyDown(input, { key: "Enter" });
  expect(await screen.findByText("Anna Malá")).toBeVisible();
  expect(screen.queryByText("anna.admin")).toBeNull();
  expect(requests[0].searchParams.get("search")).toBe("Anna");
  expect(requests[0].searchParams.get("active")).toBe("true");
  fireEvent.click(screen.getByText("Přidat"));
  expect(select).toHaveBeenCalledWith({ id: "other", name: "Anna Malá", username: "anna.m" });
  fireEvent.keyDown(input, { key: "Enter" });
  await waitFor(() => expect(requests).toHaveLength(2));
  fireEvent.change(input, { target: { value: "Eva" } });
  expect(screen.queryByText("Anna Malá")).toBeNull();
});
