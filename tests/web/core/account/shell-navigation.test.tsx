import type { User } from "@core/auth/api";

import { accountPaths } from "@core/account/navigation";
import { useAuthStore } from "@core/auth/store";
import {
  MobileAccount,
  ShellNotifications,
  SidebarAccount,
} from "@core/shell/components/ShellAccount";
import { cleanup, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { mountWorkspace } from "../../fixtures/workspace";
import { openActions } from "../../render";

vi.mock("../../../../packages/core-web/node_modules/next-themes/dist/index.mjs", () => ({
  useTheme: () => ({ theme: "system", setTheme: vi.fn() }),
}));
afterEach(() => {
  cleanup();
  useAuthStore.setState({ user: null });
});

function signIn(required: boolean) {
  useAuthStore.setState({
    user: {
      id: "u",
      username: "anna",
      display_name: "Anna",
      permissions: ["profile.self.read"],
      active_role: "teacher",
      must_change_password: required,
    } as User,
  });
}

it("routes a forced password change to security without notification shortcuts", () => {
  signIn(true);
  const view = mountWorkspace(
    <>
      <ShellNotifications />
      <SidebarAccount pending={false} onNavigate={vi.fn()} />
    </>,
  );
  expect(screen.getByRole("link")).toHaveAttribute("href", accountPaths.security);
  expect(view.container.querySelector('a[href*="notifications"]')).toBeNull();
});
it.each([
  true,
  false,
])("limits the mobile account menu during a password reset (%s)", async (required) => {
  signIn(required);
  mountWorkspace(<MobileAccount />);
  openActions(screen.getByRole("button"));
  await screen.findByText("Odhlásit se");
  expect(document.querySelector("a.account-identity")).toHaveAttribute(
    "href",
    required ? accountPaths.security : accountPaths.profile,
  );
  expect(Boolean(document.querySelector('a[href$="?tab=work"]'))).toBe(!required);
});
