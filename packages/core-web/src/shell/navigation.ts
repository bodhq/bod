import type { NavItem } from "../ui/navigation/NavList";

import { LayoutDashboard } from "lucide-react";

import { i18n, type MessageReference, messageLabel, i18n as moduleI18n } from "../i18n/runtime";

export interface NavigationItem extends NavItem {
  personalTitle?: string;
  titleKey?: MessageReference;
  personalTitleKey?: MessageReference;
}

export const HOME_NAVIGATION: NavigationItem[] = [
  {
    get title() {
      return moduleI18n.t("core:copy.overview2");
    },
    titleKey: { namespace: "core", key: "nav.overview" },
    href: "/app",
    icon: LayoutDashboard,
  },
];

/** Labels belong to navigation metadata; consumers only choose the audience. */
export function navigationTitle(item: NavigationItem, personal = false) {
  const reference = personal ? (item.personalTitleKey ?? item.titleKey) : item.titleKey;
  if (reference) return messageLabel(reference);
  return personal ? (item.personalTitle ?? item.title) : item.title;
}

const accountPageKeys = {
  "/app": "nav.overview",
  "/app/settings": "nav.account",
  "/app/settings/profile": "nav.profile",
  "/app/settings/security": "nav.security",
  "/app/settings/appearance": "nav.appearance",
  "/app/settings/access": "nav.access",
} as const;

export interface BreadcrumbItem {
  title: string;
  href?: string;
}

export function pageBreadcrumbs(
  pathname: string,
  personal = false,
  navigation: readonly NavigationItem[] = HOME_NAVIGATION,
): BreadcrumbItem[] {
  const pageNames = {
    ...Object.fromEntries(navigation.map((item) => [item.href, navigationTitle(item, personal)])),
    ...Object.fromEntries(
      Object.entries(accountPageKeys).map(([path, key]) => [path, i18n.t(key)]),
    ),
  };
  if (pathname === "/app") return [{ title: i18n.t("nav.overview") }];
  return [
    { title: i18n.t("nav.overview"), href: "/app" },
    ...Object.entries(pageNames)
      .filter(([path]) => path !== "/app" && (pathname === path || pathname.startsWith(`${path}/`)))
      .sort(([a], [b]) => a.length - b.length)
      .map(([href, title]) => ({ title, href })),
  ];
}
