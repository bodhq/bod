import type { ReactNode } from "react";

import { Menu } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";

import { useAppearanceStore } from "../appearance/preferences";
import { useAuthUser } from "../auth/store";
import { useTranslation } from "../i18n/runtime";
import { NotificationBell } from "../notifications/views/NotificationBell";
import { Link, usePathname } from "../routing";
import { Avatar } from "../ui/feedback/Avatar";
import { Skeleton } from "../ui/feedback/Skeleton";
import { NavigationButton } from "../ui/navigation/NavigationButton";
import { BreadcrumbsProvider } from "../ui/navigation/PageBreadcrumbs";
import { Dialog } from "../ui/overlays/Dialog";
import { AppSidebar } from "./AppSidebar";
import {
  type BreadcrumbItem,
  HOME_NAVIGATION,
  type NavigationItem,
  navigationTitle,
  pageBreadcrumbs,
} from "./navigation";
import { ShellFrame } from "./ShellFrame";

const compactQuery = "(min-width: 768px) and (max-width: 1023px)";
const compactSnapshot = () => window.matchMedia(compactQuery).matches;
const subscribeCompact = (listener: () => void) => {
  const media = window.matchMedia(compactQuery);
  media.addEventListener("change", listener);
  return () => media.removeEventListener("change", listener);
};

export function AppShell({
  children,
  navigationPending = false,
  breadcrumbs = [],
  navigation = HOME_NAVIGATION,
}: {
  children: ReactNode;
  navigationPending?: boolean;
  breadcrumbs?: BreadcrumbItem[];
  navigation?: readonly NavigationItem[];
}) {
  const { t } = useTranslation();
  const pathname = usePathname();
  const user = useAuthUser();
  const compact = useSyncExternalStore(subscribeCompact, compactSnapshot, () => false);
  const current = navigation.find(
    (item) =>
      pathname === item.href || (item.href !== "/app" && pathname.startsWith(`${item.href}/`)),
  );
  const currentTitle =
    pathname === "/app/settings/access"
      ? t("nav.access")
      : pathname.startsWith("/app/settings")
        ? t("nav.account")
        : current
          ? navigationTitle(current)
          : t("nav.title");
  const displayName = user?.display_name || user?.first_name || user?.username || t("nav.account");
  const trail = [...pageBreadcrumbs(pathname, false, navigation), ...breadcrumbs];
  // biome-ignore lint/correctness/useExhaustiveDependencies: New pages reset scroll; query edits keep the current position.
  useEffect(() => {
    document.getElementById("main-content")?.scrollTo?.(0, 0);
  }, [pathname]);
  const collapsed = useAppearanceStore((state) => state.sidebarCollapsed);
  const [mobileOpen, setMobileOpen] = useState(false);
  useEffect(() => {
    const media = window.matchMedia("(min-width: 1024px)");
    const close = () => {
      if (media.matches) setMobileOpen(false);
    };
    media.addEventListener("change", close);
    return () => media.removeEventListener("change", close);
  }, []);
  return (
    <BreadcrumbsProvider items={trail}>
      <ShellFrame
        collapsed={collapsed || compact}
        before={
          <a tabIndex={0} href="#main-content" className="skip-link">
            {t("nav.skip")}
          </a>
        }
        sidebar={
          <AppSidebar
            navigation={navigation}
            navigationPending={navigationPending}
            accountPending={!user}
            compact={compact}
            onExpand={() => setMobileOpen(true)}
          />
        }
        header={
          <header className="mobile-shell-header">
            <NavigationButton
              aria-label={t("nav.open")}
              aria-haspopup="dialog"
              aria-expanded={mobileOpen}
              onClick={() => setMobileOpen(true)}
            >
              <Menu size={20} />
            </NavigationButton>
            <p className="mobile-shell-title">
              {navigationPending && !current ? <Skeleton variant="title" /> : currentTitle}
            </p>
            <NotificationBell />
            <Link
              href="/app/settings/profile"
              className="nav-link mobile-shell-account"
              aria-label={t("nav.account")}
            >
              {user ? (
                <Avatar src={user.avatar_url} name={displayName} className="sidebar-avatar" />
              ) : (
                <Skeleton className="sidebar-avatar" />
              )}
            </Link>
          </header>
        }
        after={
          <Dialog
            open={mobileOpen}
            onClose={() => setMobileOpen(false)}
            title={t("nav.title")}
            className="mobile-navigation"
            presentation="drawer"
          >
            <AppSidebar
              navigation={navigation}
              navigationPending={navigationPending}
              accountPending={!user}
              mobile
              onNavigate={() => setMobileOpen(false)}
            />
          </Dialog>
        }
      >
        {children}
      </ShellFrame>
    </BreadcrumbsProvider>
  );
}
