import type { ReactNode } from "react";

import { Menu } from "lucide-react";
import { useMemo, useState } from "react";

import { useAuthUser } from "../../auth/store";
import { useTranslation } from "../../i18n/runtime";
import { usePathname } from "../../routing";
import { NavigationButton } from "../../ui/navigation/NavigationButton";
import { BreadcrumbsProvider } from "../../ui/navigation/PageBreadcrumbs";
import { MobileNavigationTarget } from "../../ui/navigation/ResponsiveNavigation";
import { Dialog } from "../../ui/overlays/Dialog";
import { useShellLayout } from "../hooks/useShellLayout";
import {
  type BreadcrumbItem,
  HOME_NAVIGATION,
  type NavigationItem,
  pageBreadcrumbs,
  shellNavigation,
  shellTitle,
} from "../navigation";
import { AppSidebar } from "./AppSidebar";
import { MobileAccount, ShellNotifications } from "./ShellAccount";
import { CommandTrigger, PageMenu, ShellCommands } from "./ShellCommands";
import { MobileBar, ShellFrame } from "./ShellFrame";

export function AppShell({
  children,
  navigationPending = false,
  breadcrumbs,
  navigation = HOME_NAVIGATION,
}: {
  children: ReactNode;
  navigationPending?: boolean;
  breadcrumbs?: BreadcrumbItem[];
  navigation?: readonly NavigationItem[];
}) {
  const { t } = useTranslation();
  const pathname = usePathname();
  const restricted = !!useAuthUser()?.must_change_password;
  const { frame, screen, collapsed, drawer, open, close, toggle } = useShellLayout(pathname);
  const links = useMemo(
    () => shellNavigation(navigation, restricted, t("nav.overview")),
    [navigation, restricted, t],
  );
  const trail = useMemo(
    () => [...pageBreadcrumbs(pathname, false, links.items), ...(breadcrumbs ?? [])],
    [pathname, links, breadcrumbs],
  );
  const [target, setTarget] = useState<HTMLDivElement | null>(null);
  const title = shellTitle(pathname, links.items);
  return (
    <ShellCommands navigation={links.items} pending={navigationPending}>
      <BreadcrumbsProvider items={trail}>
        <ShellFrame
          ref={frame}
          collapsed={collapsed}
          before={
            <a tabIndex={0} href="#main-content" className="skip-link">
              {t("nav.skip")}
            </a>
          }
          sidebar={
            screen !== "phone" && (
              <AppSidebar
                navigation={links}
                pending={navigationPending}
                mode={screen === "tablet" ? "tablet" : collapsed ? "collapsed" : "expanded"}
                onToggle={screen === "tablet" ? open : toggle}
              />
            )
          }
          header={
            <MobileBar
              navigationRef={screen === "phone" ? setTarget : undefined}
              title={title}
              pending={navigationPending && !title}
              menu={
                <NavigationButton
                  aria-label={t("nav.open")}
                  aria-haspopup="dialog"
                  aria-expanded={drawer}
                  onClick={open}
                >
                  <Menu size={20} />
                </NavigationButton>
              }
            >
              {!restricted && <CommandTrigger compact mobile />}
              {screen === "phone" && <ShellNotifications />}
              <MobileAccount />
            </MobileBar>
          }
          after={
            <>
              <PageMenu />
              <Dialog
                open={drawer}
                onClose={close}
                title={t("nav.title")}
                className="mobile-navigation"
                presentation="drawer"
                initialFocus="title"
              >
                <AppSidebar
                  navigation={links}
                  pending={navigationPending}
                  mode="drawer"
                  onToggle={close}
                />
              </Dialog>
            </>
          }
        >
          <MobileNavigationTarget.Provider value={screen === "phone" ? target : null}>
            {children}
          </MobileNavigationTarget.Provider>
        </ShellFrame>
      </BreadcrumbsProvider>
    </ShellCommands>
  );
}
