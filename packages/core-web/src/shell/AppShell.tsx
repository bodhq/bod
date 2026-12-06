import type { ReactNode } from "react";

import { Menu } from "lucide-react";
import { useEffect, useState } from "react";

import { useAppearanceStore } from "../appearance/preferences";
import { ThemeToggle } from "../appearance/ThemeToggle";
import { useTranslation } from "../i18n/runtime";
import { usePathname } from "../routing/index";
import { Button } from "../ui/actions/Button";
import { BreadcrumbsProvider } from "../ui/navigation/PageBreadcrumbs";
import { Dialog } from "../ui/overlays/Dialog";
import { AppSidebar } from "./AppSidebar";
import {
  type BreadcrumbItem,
  HOME_NAVIGATION,
  type NavigationItem,
  pageBreadcrumbs,
} from "./navigation";

export function AppShell({
  children,
  breadcrumbs = [],
  navigation = HOME_NAVIGATION,
}: {
  children: ReactNode;
  breadcrumbs?: BreadcrumbItem[];
  navigation?: readonly NavigationItem[];
}) {
  const { t } = useTranslation();
  const pathname = usePathname();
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
    <BreadcrumbsProvider
      items={trail}
      actions={
        <>
          <Button
            className="mobile-menu"
            variant="ghost"
            size="icon"
            aria-label={t("nav.open")}
            aria-haspopup="dialog"
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen(true)}
          >
            <Menu size={20} />
          </Button>
          <ThemeToggle />
        </>
      }
    >
      <div className="app-shell" data-sidebar-collapsed={collapsed}>
        <a href="#main-content" className="skip-link">
          {t("nav.skip")}
        </a>
        <AppSidebar navigation={navigation} />
        <div className="app-shell-content">
          <main id="main-content" tabIndex={-1} className="app-main">
            {children}
          </main>
        </div>
        <Dialog
          open={mobileOpen}
          onClose={() => setMobileOpen(false)}
          title={t("nav.title")}
          className="mobile-navigation"
          presentation="drawer"
        >
          <AppSidebar navigation={navigation} mobile onNavigate={() => setMobileOpen(false)} />
        </Dialog>
      </div>
    </BreadcrumbsProvider>
  );
}
