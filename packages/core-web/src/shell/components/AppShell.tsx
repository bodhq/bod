import type { ReactNode } from "react";

import { Menu } from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { useAppearanceStore } from "../../appearance/preferences";
import { useAuthUser } from "../../auth/store";
import { useTranslation } from "../../i18n/runtime";
import { NotificationBell } from "../../notifications/components/NotificationBell";
import { Link, usePathname } from "../../routing";
import { Avatar } from "../../ui/feedback/Avatar";
import { Skeleton } from "../../ui/feedback/Skeleton";
import { revealHeading } from "../../ui/motion";
import { NavigationButton } from "../../ui/navigation/NavigationButton";
import { BreadcrumbsProvider } from "../../ui/navigation/PageBreadcrumbs";
import { Dialog } from "../../ui/overlays/Dialog";
import {
  type BreadcrumbItem,
  HOME_NAVIGATION,
  type NavigationItem,
  navigationTitle,
  pageBreadcrumbs,
} from "../navigation";
import { AppSidebar } from "./AppSidebar";
import { CommandTrigger, PageMenu, ShellCommands } from "./ShellCommands";
import { ShellFrame, SidebarNotificationPlaceholder } from "./ShellFrame";

function viewport(query: string) {
  return function useViewport() {
    return useSyncExternalStore(subscribe, snapshot, () => false);
  };
  function snapshot() {
    return window.matchMedia(query).matches;
  }
  function subscribe(listener: () => void) {
    const media = window.matchMedia(query);
    media.addEventListener("change", listener);
    return () => media.removeEventListener("change", listener);
  }
}
const useShortSidebar = viewport("(max-height: 52rem)");
const useMobile = viewport("(max-width: 767px)");
const useCompact = viewport("(min-width: 768px) and (max-width: 1023px)");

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
  const compact = useCompact();
  const shortSidebar = useShortSidebar();
  const mobile = useMobile();
  const current = navigation.find(
    (item) =>
      pathname === item.href || (item.href !== "/app" && pathname.startsWith(`${item.href}/`)),
  );
  const currentTitle =
    pathname === "/app/notifications"
      ? t("notifications.title")
      : pathname === "/app/settings/access"
        ? t("nav.access")
        : pathname.startsWith("/app/settings")
          ? t("nav.account")
          : current
            ? navigationTitle(current)
            : t("nav.title");
  const displayName = user?.display_name || user?.first_name || user?.username || t("nav.account");
  const trail = useMemo(
    () => [...pageBreadcrumbs(pathname, false, navigation), ...breadcrumbs],
    [pathname, navigation, breadcrumbs],
  );
  const sidebarItems = useMemo(
    () =>
      shortSidebar && navigation.length > 8
        ? navigation.map((item) => ({ ...item, group: undefined }))
        : navigation,
    [navigation, shortSidebar],
  );
  const [mobileOpen, setMobileOpen] = useState(false);
  const expand = useCallback(() => setMobileOpen(true), []);
  const lastRoute = useRef(pathname);
  useLayoutEffect(() => {
    if (lastRoute.current === pathname) return;
    lastRoute.current = pathname;
    setMobileOpen(false);
    const main = document.getElementById("main-content");
    main?.scrollTo?.(0, 0);
    const motion = revealHeading(main);
    return () => motion?.cancel();
  }, [pathname]);
  const collapsed = useAppearanceStore((state) => state.sidebarCollapsed);
  useEffect(() => {
    const media = window.matchMedia("(min-width: 1024px)");
    const close = () => {
      if (media.matches) setMobileOpen(false);
    };
    media.addEventListener("change", close);
    return () => media.removeEventListener("change", close);
  }, []);
  return (
    <ShellCommands navigation={navigation} pending={navigationPending}>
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
              navigation={sidebarItems}
              navigationPending={navigationPending}
              accountPending={!user}
              compact={compact}
              hiddenOnPhone={mobile}
              onExpand={expand}
            />
          }
          header={
            <header className="mobile-shell-header">
              <NavigationButton
                aria-label={t("nav.open")}
                aria-haspopup="dialog"
                aria-expanded={mobileOpen}
                onClick={expand}
              >
                <Menu size={20} />
              </NavigationButton>
              <p className="mobile-shell-title" title={currentTitle}>
                {navigationPending && !current ? <Skeleton variant="title" /> : currentTitle}
              </p>
              {!user?.must_change_password && <CommandTrigger compact mobile />}
              {mobile &&
                (!user ? (
                  <SidebarNotificationPlaceholder />
                ) : (
                  !user.must_change_password && <NotificationBell />
                ))}
              <Link
                href={
                  user?.must_change_password ? "/app/settings/security" : "/app/settings/profile"
                }
                className="nav-link mobile-shell-account"
                aria-label={t("nav.account")}
              >
                {user ? (
                  <Avatar src={user.avatar_url} name={displayName} />
                ) : (
                  <Skeleton variant="avatar" />
                )}
              </Link>
            </header>
          }
          after={
            <>
              <PageMenu />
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
            </>
          }
        >
          {children}
        </ShellFrame>
      </BreadcrumbsProvider>
    </ShellCommands>
  );
}
