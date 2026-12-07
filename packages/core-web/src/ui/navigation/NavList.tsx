import type { LucideIcon } from "lucide-react";
import type { MouseEvent, ReactNode } from "react";

import { useContext } from "react";
import { useLocation } from "react-router";

import { cn } from "../../utils";
import { Link } from "./Link";
import { NavigationIconsOnly, ResponsiveNavigation } from "./ResponsiveNavigation";
import { useActiveNavigation } from "./useActiveNavigation";

export interface NavItem {
  title: string;
  href: string;
  icon: LucideIcon;
  isActive?: (pathname: string) => boolean;
}
export function NavList({
  items,
  isMinimized = false,
  className,
  ariaLabel,
  onNavigate,
  orientation = "vertical",
}: {
  items: NavItem[];
  isMinimized?: boolean;
  className?: string;
  ariaLabel?: string;
  onNavigate?: (event: MouseEvent<HTMLAnchorElement>) => void;
  orientation?: "vertical" | "horizontal";
}) {
  const pathname = useLocation().pathname;
  const compactPreference = useContext(NavigationIconsOnly);
  const iconsOnly = orientation === "horizontal" && compactPreference;
  const isCurrent = (item: NavItem) =>
    item.isActive
      ? item.isActive(pathname)
      : item.href === "/app"
        ? pathname === item.href
        : pathname === item.href || pathname.startsWith(`${item.href}/`);
  const activeIndex = items.findIndex(isCurrent);
  const activeLabel = items[activeIndex]?.title;
  const nav = useActiveNavigation(
    activeLabel,
    '[aria-current="page"]',
    orientation === "horizontal",
  );
  const wrap = (content: ReactNode) =>
    orientation === "horizontal" ? <ResponsiveNavigation>{content}</ResponsiveNavigation> : content;
  return wrap(
    <nav
      ref={nav}
      aria-label={ariaLabel}
      className={cn("nav-list", className)}
      data-orientation={orientation}
      data-icons-only={iconsOnly || undefined}
    >
      {items.map((item) => {
        const { title, href, icon: Icon } = item;
        const active = isCurrent(item);
        return (
          <Link
            key={href}
            href={href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            aria-label={isMinimized || iconsOnly ? title : undefined}
            title={isMinimized || iconsOnly ? title : undefined}
            data-collapsed={isMinimized}
            className="nav-link"
          >
            <Icon aria-hidden="true" />
            <span className="nav-label" aria-hidden={isMinimized || iconsOnly || undefined}>
              {title}
            </span>
          </Link>
        );
      })}
    </nav>,
  );
}
