import { ExtensionProvider } from "@core/modules/extensions";
import { notificationsApi } from "@core/notifications/api";
import { NotificationBell } from "@core/notifications/components/NotificationBell";
import { NotificationFeed } from "@core/notifications/components/NotificationFeed";
import { NotificationPreferences } from "@core/notifications/components/NotificationPreferences";
import { useInbox } from "@core/notifications/hooks/useInbox";
import { CountIndicator } from "@core/ui/feedback/CountIndicator";
import { ConfirmProvider } from "@core/ui/overlays/ConfirmProvider";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { render } from "../render";

vi.mock("@core/notifications/components/BrowserAlerts", () => ({ BrowserAlerts: () => null }));
vi.mock("@core/auth/hooks/usePermissions", () => ({ usePermissions: () => () => true }));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

async function preferences() {
  vi.spyOn(notificationsApi, "preferences").mockResolvedValue([
    { event_type: "calendar.event_created", enabled: true },
    { event_type: "communication.mentioned", enabled: false },
  ]);
  vi.spyOn(notificationsApi, "devices").mockResolvedValue([]);
  const presentation = {
    group: (type: string) => (type.startsWith("calendar.") ? "Kalendář" : "Zprávy"),
    title: (type: string) => (type.startsWith("calendar.") ? "Nová událost" : "Zmínka"),
  };
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ExtensionProvider value={{ "notifications.presentation": presentation }}>
        <ConfirmProvider>
          <NotificationPreferences />
        </ConfirmProvider>
      </ExtensionProvider>
    </QueryClientProvider>,
  );
  await screen.findByText("Nová událost");
}

it("keeps the category navigation mounted and reserves the description for devices", async () => {
  await preferences();
  const search = screen.getByPlaceholderText("Hledat oznámení");
  fireEvent.click(screen.getByRole("radio", { name: "Připojená zařízení" }));
  expect(screen.getByPlaceholderText("Hledat oznámení")).toBe(search);
  expect(screen.getAllByText("Doručování oznámení").length).toBeGreaterThan(0);
  expect(screen.queryByText("Nová událost")).toBeNull();
});

it("restores the selected category after searching across notification types", async () => {
  await preferences();
  fireEvent.click(screen.getByRole("radio", { name: "Zprávy" }));
  const search = screen.getByPlaceholderText("Hledat oznámení");
  fireEvent.change(search, { target: { value: "udalost" } });
  expect(screen.getByText("Nová událost")).toBeTruthy();
  fireEvent.change(search, { target: { value: "" } });
  expect(screen.getByText("Zmínka")).toBeTruthy();
  expect(screen.queryByText("Nová událost")).toBeNull();
});

it("hides zero and keeps the full accessible count when compact counts overflow", () => {
  const { rerender } = render(<CountIndicator compact count={0} />);
  expect(screen.queryByRole("status")).toBeNull();
  rerender(<CountIndicator compact count={99} />);
  expect(screen.getByRole("status").textContent).toBe("99");
  rerender(<CountIndicator compact count={125} label="Nepřečteno: 125" />);
  expect(screen.getByRole("status", { name: "Nepřečteno: 125" }).textContent).toBe("99+");
  rerender(<CountIndicator count={125} />);
  expect(screen.getByRole("status").textContent).toBe("125");
});

it("announces the full unread total on the notification button", () => {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  client.setQueryData(["notifications", "inbox", false, undefined], {
    items: [],
    unread_count: 125,
  });
  render(
    <QueryClientProvider client={client}>
      <NotificationBell />
    </QueryClientProvider>,
  );
  expect(screen.getByRole("button", { name: /Nepřečteno: 125/ })).toBeVisible();
});

it.each([
  true,
  false,
])("shows a single status badge only for unread notifications (preview %s)", (preview) => {
  const client = new QueryClient();
  const created_at = "2026-09-10T09:30:00Z";
  client.setQueryData(["notifications", "inbox", false, undefined], {
    items: [null, created_at].map((read_at, id) => ({
      id: String(id),
      event_type: "identity.new_browser",
      source_type: "account_security",
      read_at,
      created_at,
    })),
    unread_count: 1,
  });
  function Feed() {
    const model = useInbox({ enabled: false, preview });
    return <NotificationFeed model={model} close={preview ? vi.fn() : undefined} empty="Empty" />;
  }
  render(
    <QueryClientProvider client={client}>
      <Feed />
    </QueryClientProvider>,
  );
  const badge = screen.getByText("Nepřečtená").closest(".ui-badge");
  expect(badge).toHaveAttribute("data-kind", "status");
  expect(badge).toHaveAttribute("data-tone", "info");
  expect(badge).toHaveAttribute("data-variant", preview ? "plain" : "soft");
  expect(badge?.closest("a")).toBe(screen.getAllByRole("link")[0]);
});
