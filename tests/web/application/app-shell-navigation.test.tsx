import type { User } from "@core/auth/api";

import { workspaceBreadcrumbs } from "@application/navigation";
import { useAuthStore } from "@core/auth/store";
import { AppShell } from "@core/shell/components/AppShell";
import { pageBreadcrumbs } from "@core/shell/navigation";
import { PageHeader } from "@core/ui/layout/Page";
import { screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { modules, resources } from "../fixtures/catalog";
import { render } from "../render";

const navigation = modules.map((module) => module.navigation);

const route = vi.hoisted(() => ({ pathname: "/app/timetable" }));
vi.mock("@core/routing", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@core/routing")>()),
  usePathname: () => route.pathname,
}));
vi.mock("@core/appearance/preferences", () => ({
  useAppearanceStore: (select: (state: { sidebarCollapsed: boolean }) => unknown) =>
    select({ sidebarCollapsed: false }),
}));
vi.mock("@core/notifications/components/NotificationBell", () => ({
  NotificationBell: () => null,
}));
vi.mock("@core/shell/components/AppSidebar", () => ({ AppSidebar: () => null }));
vi.mock("@core/ui/overlays/Dialog", () => ({ Dialog: () => null }));

afterEach(() => {
  useAuthStore.setState({ user: null });
  vi.restoreAllMocks();
});

it("replaces breadcrumbs across repeated workspace changes even when two levels share a URL", () => {
  useAuthStore.setState({
    user: { id: "viewer", username: "viewer", permissions: ["profile.self.read"] } as User,
  });
  const errors = vi.spyOn(console, "error").mockImplementation(() => {});
  const visits = [
    ["/app/timetable", "step=plans"],
    ["/app/timetable", "step=groups"],
    ["/app/timetable", "step=plans"],
    ["/app/timetable", "step=teaching"],
    ["/app/timetable", "step=groups"],
    ["/app/classbook", "view=journal"],
    ["/app/rooms", "evidence=rooms&record=room&section=groups"],
    ["/app/settings/security", ""],
    ["/app", ""],
  ] as const;
  const { rerender } = render(
    <AppShell navigation={navigation}>
      <PageHeader title="Stránka" description="Popis stránky" />
    </AppShell>,
  );
  for (let repeat = 0; repeat < 3; repeat++) {
    for (const [pathname, query] of visits) {
      route.pathname = pathname;
      const breadcrumbs = workspaceBreadcrumbs(
        pathname,
        new URLSearchParams(query),
        resources,
        () => true,
        "admin",
        modules,
      );
      rerender(
        <AppShell navigation={navigation} breadcrumbs={breadcrumbs}>
          <PageHeader title="Stránka" description="Popis stránky" />
        </AppShell>,
      );
      const expected = [...pageBreadcrumbs(pathname, false, navigation), ...breadcrumbs];
      const nav = screen.getByRole("navigation", { name: "Drobečková navigace" });
      expect(Array.from(nav.querySelectorAll("a, span"), (element) => element.textContent)).toEqual(
        expected.map((item) => item.title),
      );
      expect(nav.querySelectorAll('[aria-current="page"]')).toHaveLength(1);
      expect(nav.querySelector('[aria-current="page"]')).toHaveTextContent(
        expected.at(-1)?.title ?? "",
      );
      const header = nav.closest("header");
      expect(header).toContainElement(screen.getByRole("heading", { name: "Stránka" }));
      expect(header).toHaveTextContent("Popis stránky");
      const mobileHeader = screen
        .getByRole("button", { name: "Otevřít navigaci" })
        .closest("header");
      expect(mobileHeader).toContainElement(
        screen.getByRole("button", { name: "Otevřít navigaci" }),
      );
      const account = within(mobileHeader as HTMLElement).getByRole("button", {
        name: "Můj účet",
        exact: true,
      });
      expect(account).toBeVisible();
      expect(account).toHaveAttribute("aria-expanded", "false");
      expect(account.getAttribute("popovertarget")).toBe(account.getAttribute("aria-controls"));
      expect(document.getElementById(account.getAttribute("aria-controls") ?? "")).toHaveAttribute(
        "popover",
        "auto",
      );
      expect(document.querySelector(".app-topbar")).toBeNull();
      expect(within(nav).queryAllByRole("link")).toHaveLength(
        expected.slice(0, -1).filter((item) => item.href).length,
      );
    }
  }
  expect(errors).not.toHaveBeenCalled();
});

it("keeps the page title out of the breadcrumb when it is already the heading", () => {
  route.pathname = "/app/settings/security";
  render(
    <AppShell navigation={navigation}>
      <PageHeader title="Zabezpečení" />
    </AppShell>,
  );
  const nav = screen.getByRole("navigation", { name: "Drobečková navigace" });
  expect(Array.from(nav.querySelectorAll("a, span"), (element) => element.textContent)).toEqual([
    "Přehled",
    "Můj účet",
  ]);
  expect(nav.querySelector('[aria-current="page"]')).toBeNull();
});
