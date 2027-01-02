import type { LucideIcon } from "lucide-react";
import type { MouseEvent, ReactNode } from "react";

import { ChevronDown } from "lucide-react";
import { memo, useContext, useId, useLayoutEffect, useState } from "react";
import { useLocation } from "react-router";

import { cn } from "../../utils";
import { Tooltip } from "../overlays/Tooltip";
import { CommandNavigation, usePageCommands } from "./commands";
import { Link } from "./Link";
import { NavigationButton } from "./NavigationButton";
import { NavigationIconsOnly, ResponsiveNavigation } from "./ResponsiveNavigation";
import { useActiveNavigation } from "./useActiveNavigation";

export interface NavItem {
  id?: string;
  group?: string;
  title: string;
  mobileTitle?: string;
  href: string;
  icon: LucideIcon;
  isActive?: (pathname: string) => boolean;
}

export function matchesNavigationPath(pathname: string, href: string) {
  return (
    pathname === href ||
    pathname === `${href}/` ||
    (href !== "/app" && pathname.startsWith(`${href}/`))
  );
}

export function isNavigationActive(item: NavItem, pathname: string) {
  return item.isActive?.(pathname) ?? matchesNavigationPath(pathname, item.href);
}

function NavigationGroup({
  title,
  active,
  compact,
  children,
}: {
  title: string;
  active?: string;
  compact: boolean;
  children: ReactNode;
}) {
  const id = useId();
  const [expanded, setExpanded] = useState(true);
  useLayoutEffect(() => {
    if (active) setExpanded(true);
  }, [active]);
  return (
    <div className="nav-group">
      <div className="nav-group-heading" inert={compact}>
        <div>
          <NavigationButton
            className="nav-group-toggle"
            size="default"
            aria-label={title}
            aria-expanded={expanded}
            aria-controls={id}
            onClick={() => setExpanded(!expanded)}
          >
            <span className="nav-label ui-eyebrow">{title}</span>
            <ChevronDown aria-hidden="true" />
          </NavigationButton>
        </div>
      </div>
      <div id={id} className="nav-group-body" inert={!compact && !expanded}>
        <div>{children}</div>
      </div>
    </div>
  );
}

type NavListProps = {
  items: NavItem[];
  isMinimized?: boolean;
  className?: string;
  ariaLabel?: string;
  onNavigate?: (event: MouseEvent<HTMLAnchorElement>) => void;
  orientation?: "vertical" | "horizontal";
};

// pro odkazy se spolecnym nazvem a jedinym aktivnim cilem, pro filtry pouzij ChoiceGroup.
export function NavList(props: NavListProps) {
  const { pathname } = useLocation();
  return <NavItems {...props} pathname={pathname} />;
}

const NavItems = memo(function NavItems({
  pathname,
  items,
  isMinimized = false,
  className,
  ariaLabel,
  onNavigate,
  orientation = "vertical",
}: NavListProps & { pathname: string }) {
  const compactPreference = useContext(NavigationIconsOnly);
  const isCurrent = (item: NavItem) => isNavigationActive(item, pathname);
  const groups = new Map<string | undefined, NavItem[]>();
  for (const item of items) {
    const group = groups.get(item.group);
    if (group) group.push(item);
    else groups.set(item.group, [item]);
  }
  const activeIndex = items.findIndex(isCurrent);
  const activeKey = items[activeIndex]?.id ?? items[activeIndex]?.href;
  const contextual = useContext(CommandNavigation);
  usePageCommands(
    contextual
      ? items
          .filter((item) => !isCurrent(item))
          .map((item) => ({
            id: item.id ?? item.href,
            href: item.href,
            title: item.title,
            icon: item.icon,
          }))
      : undefined,
  );
  const nav = useActiveNavigation(
    activeKey,
    '[aria-current="page"]',
    orientation === "horizontal" ? "tabs" : "vertical",
  );
  const renderLinks = (close?: () => void) => {
    const iconsOnly = !close && orientation === "horizontal" && compactPreference;
    return (
      <nav
        ref={close ? undefined : nav}
        aria-label={ariaLabel}
        className={cn("nav-list", className)}
        data-orientation={close ? "vertical" : orientation}
        data-icons-only={iconsOnly || undefined}
      >
        {Array.from(groups, ([group, members]) => {
          const links = members.map((item) => {
            const { title, href, icon: Icon } = item;
            const active = isCurrent(item);
            return (
              <Tooltip
                key={item.id ?? href}
                label={title}
                disabled={!isMinimized && !iconsOnly}
                side={isMinimized ? "right" : "bottom"}
              >
                <Link
                  href={href}
                  data-initial-focus={close && active ? true : undefined}
                  onClick={
                    close
                      ? (event) => {
                          onNavigate?.(event);
                          if (!event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey)
                            close();
                        }
                      : onNavigate
                  }
                  aria-current={active ? "page" : undefined}
                  aria-label={isMinimized || iconsOnly ? title : undefined}
                  data-collapsed={isMinimized}
                  className="nav-link"
                >
                  <Icon aria-hidden="true" />
                  <span className="nav-label" aria-hidden={isMinimized || iconsOnly || undefined}>
                    {title}
                  </span>
                </Link>
              </Tooltip>
            );
          });
          return group ? (
            <NavigationGroup
              key={group}
              title={group}
              active={members.find(isCurrent)?.href}
              compact={isMinimized}
            >
              {links}
            </NavigationGroup>
          ) : (
            links
          );
        })}
      </nav>
    );
  };
  return orientation === "horizontal" ? (
    <ResponsiveNavigation
      count={items.length}
      label={ariaLabel}
      current={items[activeIndex]?.title}
      mobileTitle={items[activeIndex]?.mobileTitle}
    >
      {renderLinks}
    </ResponsiveNavigation>
  ) : (
    renderLinks()
  );
});
