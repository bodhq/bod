import type { NavItem } from "@/core/ui/navigation/NavList";

import { LayoutDashboard } from "lucide-react";

export interface NavigationItem extends NavItem {
  personalTitle?: string;
}

export const HOME_NAVIGATION: NavigationItem[] = [
  { title: "Přehled", href: "/app", icon: LayoutDashboard },
];

/** Labels belong to navigation metadata; consumers only choose the audience. */
export function navigationTitle(item: NavigationItem, personal = false) {
  return personal && "personalTitle" in item ? (item.personalTitle ?? item.title) : item.title;
}

const accountPageNames: Record<string, string> = {
  "/app": "Přehled",
  "/app/settings": "Můj účet",
  "/app/settings/profile": "Osobní údaje",
  "/app/settings/security": "Zabezpečení",
  "/app/settings/appearance": "Vzhled a přístupnost",
  "/app/settings/access": "Správa přístupů",
};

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
    ...accountPageNames,
  };
  if (pathname === "/app") return [{ title: "Přehled" }];
  return [
    { title: "Přehled", href: "/app" },
    ...Object.entries(pageNames)
      .filter(([path]) => path !== "/app" && (pathname === path || pathname.startsWith(`${path}/`)))
      .sort(([a], [b]) => a.length - b.length)
      .map(([href, title]) => ({ title, href })),
  ];
}
