import type { NavigationItem } from "../navigation";

import { Bell, Search } from "lucide-react";
import {
  memo,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useState,
} from "react";
import { createStore, useStore } from "zustand";

import { useAccountNavigation } from "../../account/layout/AccountNavigation";
import { usePermissions } from "../../auth/hooks/usePermissions";
import { useAuthStore, useAuthUser } from "../../auth/store";
import { useTranslation } from "../../i18n/runtime";
import { usePathname, useSearchParams } from "../../routing";
import { CommandRegistration, OpenCommands, type PageCommand } from "../../ui/navigation/commands";
import { NavigationButton } from "../../ui/navigation/NavigationButton";
import { ActionDropdown, CopyMenuAction, MenuAction } from "../../ui/overlays/ActionMenu";
import { CommandPalette } from "../../ui/overlays/CommandPalette";
import { Tooltip } from "../../ui/overlays/Tooltip";
import { searchText } from "../../ui/search";
import { navigationTitle } from "../navigation";

export function PageMenu() {
  const { t } = useTranslation();
  const show = useContext(OpenCommands);
  if (!show) return null;
  return (
    <ActionDropdown contextual lazy trigger={null} label={t("context.actions")}>
      {(close, context) => (
        <>
          <MenuAction
            aria-label={t("palette.title")}
            onClick={() => {
              close();
              show();
            }}
          >
            <Search size={18} aria-hidden="true" />
            {t("palette.title")}
          </MenuAction>
          {!context?.href && (
            <CopyMenuAction
              label={t("context.copyPage")}
              text={window.location.href}
              close={close}
              link
            />
          )}
        </>
      )}
    </ActionDropdown>
  );
}

export function CommandTrigger({
  compact = false,
  mobile = false,
}: {
  compact?: boolean;
  mobile?: boolean;
}) {
  const { t } = useTranslation();
  const show = useContext(OpenCommands);
  const mac = /Mac|iPhone|iPad/.test(navigator.platform);
  return (
    <Tooltip label={t("palette.title")} disabled={!compact || mobile} side="right">
      <NavigationButton
        className={mobile ? "mobile-shell-search" : "sidebar-search"}
        size={mobile ? "icon" : "default"}
        aria-label={t(compact || mobile ? "palette.title" : "palette.open")}
        aria-keyshortcuts="Control+k Meta+k"
        aria-haspopup="dialog"
        disabled={!show}
        onClick={show ?? undefined}
      >
        <Search aria-hidden="true" />
        {!mobile && (
          <span className="nav-label" aria-hidden="true">
            {t("palette.open")}
            <kbd>{t(mac ? "palette.shortcutMac" : "palette.shortcut")}</kbd>
          </span>
        )}
      </NavigationButton>
    </Tooltip>
  );
}

export function ShellCommands({
  navigation,
  pending,
  children,
}: {
  navigation: readonly NavigationItem[];
  pending: boolean;
  children: ReactNode;
}) {
  const user = useAuthUser();
  const version = useAuthStore((state) => state.sessionVersion);
  const pathname = usePathname();
  const params = useSearchParams();
  const [open, setOpen] = useState(false);
  const [registry] = useState(() =>
    createStore<Record<string, readonly PageCommand[]>>(() => ({})),
  );
  const sources = useStore(registry, (state) => (open ? state : null));
  const register = useCallback(
    (key: string, commands: readonly PageCommand[]) => {
      registry.setState({ [key]: commands });
      return () =>
        registry.setState((current) => {
          const next = { ...current };
          delete next[key];
          return next;
        }, true);
    },
    [registry],
  );
  const enabled = !!user && !user.must_change_password;
  const show = useCallback(() => setOpen(true), []);
  const close = useCallback(() => setOpen(false), []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: po zmene relace nebo stranky zavrit i otevrenou nabidku
  useLayoutEffect(() => setOpen(false), [version, pathname, params]);
  useEffect(() => {
    if (!enabled) return;
    const shortcut = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.altKey ||
        event.shiftKey ||
        !(event.ctrlKey || event.metaKey) ||
        event.key.toLowerCase() !== "k"
      )
        return;
      if (document.querySelector("dialog[open]:not(.ui-command-palette)")) return;
      event.preventDefault();
      if (event.repeat) return;
      for (const popup of document.querySelectorAll<HTMLElement>(".ui-popover:popover-open")) {
        popup.hidePopover();
      }
      setOpen(!open);
    };
    document.addEventListener("keydown", shortcut);
    return () => document.removeEventListener("keydown", shortcut);
  }, [enabled, open]);
  return (
    <OpenCommands.Provider value={enabled ? show : null}>
      <CommandRegistration.Provider value={enabled && !pending ? register : null}>
        {children}
      </CommandRegistration.Provider>
      {enabled && (
        <ShellPalette
          key={version}
          open={open}
          onClose={close}
          navigation={navigation}
          pending={pending}
          sources={sources}
        />
      )}
    </OpenCommands.Provider>
  );
}

const ShellPalette = memo(function ShellPalette({
  navigation,
  pending,
  sources,
  open,
  onClose,
}: {
  navigation: readonly NavigationItem[];
  pending: boolean;
  sources: Record<string, readonly PageCommand[]> | null;
  open: boolean;
  onClose: () => void;
}) {
  const can = usePermissions();
  const { t } = useTranslation();
  const account = useAccountNavigation();
  const context = Object.entries(sources ?? {}).flatMap(([source, items]) =>
    items.map((item) => ({ ...item, id: `${source}:${item.id}` })),
  );
  const pages = navigation.map((item) => ({
    ...item,
    id: item.href,
    title: navigationTitle(item),
  }));
  const settings = [
    ...(can("profile.self.read")
      ? [{ href: "/app/notifications", title: t("notifications.title"), icon: Bell }]
      : []),
    ...account,
  ].map((item) => ({ ...item, id: item.href }));
  const seen = new Set<string>();
  const groups = [
    { title: t("palette.context"), items: pending ? [] : context },
    { title: t("palette.pages"), items: pages },
    { title: t("nav.account"), items: settings },
  ]
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => {
        if (!item.href) return true;
        if (seen.has(item.href)) return false;
        seen.add(item.href);
        return true;
      }),
    }))
    .filter((group) => group.items.length > 0);
  return (
    <CommandPalette
      open={open}
      pending={pending}
      matches={(title, query) => searchText(title).includes(searchText(query))}
      groups={groups}
      onClose={onClose}
    />
  );
});
