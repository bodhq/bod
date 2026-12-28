import type { PageBreadcrumbItem } from "../ui/navigation/PageBreadcrumbs";

import { LayoutDashboard } from "lucide-react";

import { accountPages, accountPaths } from "../account/navigation";
import { authPaths } from "../auth/routes";
import { i18n, type MessageReference, messageLabel } from "../i18n/runtime";
import { isNavigationActive, matchesNavigationPath, type NavItem } from "../ui/navigation/NavList";

export interface NavigationItem extends NavItem {
  sections?: (
    can: (permission: string) => boolean,
    role?: string | null,
  ) => readonly {
    title: string;
    query: Record<string, string>;
    icon?: NavItem["icon"];
    group?: string;
  }[];
  personalTitle?: string;
  titleKey?: MessageReference;
  personalTitleKey?: MessageReference;
}

export const HOME_NAVIGATION: NavigationItem[] = [
  {
    get title() {
      return i18n.t("nav.overview");
    },
    titleKey: { namespace: "core", key: "nav.overview" },
    href: authPaths.home,
    icon: LayoutDashboard,
  },
];

export function navigationTitle(item: NavigationItem, personal = false) {
  const reference = personal ? (item.personalTitleKey ?? item.titleKey) : item.titleKey;
  if (reference) return messageLabel(reference);
  return personal ? (item.personalTitle ?? item.title) : item.title;
}

export function shellNavigation(
  navigation: readonly NavigationItem[],
  restricted: boolean,
  homeTitle: string,
) {
  const items = restricted
    ? []
    : navigation.map((item) => ({
        ...item,
        title: item.href === authPaths.home ? homeTitle : navigationTitle(item),
      }));
  return {
    items,
    restricted,
    home: items.filter((item) => item.href === authPaths.home),
    modules: items.filter((item) => item.href !== authPaths.home),
  };
}

export type ShellNavigation = ReturnType<typeof shellNavigation>;

export type BreadcrumbItem = PageBreadcrumbItem;

export function shellTitle(pathname: string, navigation: readonly NavItem[]) {
  if (pathname === accountPaths.notifications) return i18n.t("notifications.title");
  if (pathname === accountPaths.access) return i18n.t("nav.access");
  if (matchesNavigationPath(pathname, accountPaths.root)) return i18n.t("nav.account");
  return navigation.find((item) => isNavigationActive(item, pathname))?.title;
}

export function pageBreadcrumbs(
  pathname: string,
  personal = false,
  navigation: readonly NavigationItem[] = HOME_NAVIGATION,
): BreadcrumbItem[] {
  const title = i18n.t("nav.overview");
  if (pathname === authPaths.home) return [{ title }];
  const trail: BreadcrumbItem[] = [{ title, href: authPaths.home }];
  if (matchesNavigationPath(pathname, accountPaths.root)) {
    trail.push({ title: i18n.t("nav.account"), href: accountPaths.root });
    const page = accountPages.find(({ href }) => matchesNavigationPath(pathname, href));
    if (page) trail.push({ title: i18n.t(page.key), href: page.href });
    return trail;
  }
  return trail.concat(
    navigation
      .filter((item) => item.href !== authPaths.home && matchesNavigationPath(pathname, item.href))
      .sort((a, b) => a.href.length - b.href.length)
      .map((item) => ({ title: navigationTitle(item, personal), href: item.href })),
  );
}
