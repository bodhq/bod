import type { NavigationItem } from "../navigation";

import { Bell, Search } from "lucide-react";
import { memo, type ReactNode, useContext } from "react";

import { useAccountNavigation } from "../../account/layout/AccountNavigation";
import { accountPaths } from "../../account/navigation";
import { usePermissions } from "../../auth/hooks/usePermissions";
import { useTranslation } from "../../i18n/runtime";
import { SearchTrigger } from "../../ui/forms/SearchControl";
import { CommandRegistration, OpenCommands, type PageCommand } from "../../ui/navigation/commands";
import { NavigationButton } from "../../ui/navigation/NavigationButton";
import { ActionDropdown, CopyMenuAction, MenuAction } from "../../ui/overlays/ActionMenu";
import { CommandPalette } from "../../ui/overlays/CommandPalette";
import { Tooltip } from "../../ui/overlays/Tooltip";
import { useShellCommands } from "../hooks/useShellCommands";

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

// pro otevreni rychle navigace, pro hledani v datech pouzij pole agendy.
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
  const trigger = {
    "aria-keyshortcuts": "Control+k Meta+k",
    disabled: !show,
    onClick: show ?? undefined,
  };
  if (mobile) {
    return (
      <NavigationButton
        {...trigger}
        className="mobile-shell-search"
        aria-label={t("palette.title")}
        aria-haspopup="dialog"
      >
        <Search aria-hidden="true" />
      </NavigationButton>
    );
  }
  return (
    <Tooltip label={t("palette.title")} disabled={!compact} side="right">
      <SearchTrigger
        {...trigger}
        className="sidebar-search"
        aria-label={compact ? t("palette.title") : t("palette.open")}
      >
        <span className="nav-label">
          {t("palette.open")}
          <kbd>{t(mac ? "palette.shortcutMac" : "palette.shortcut")}</kbd>
        </span>
      </SearchTrigger>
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
  const { enabled, open, close, show, register, sources, version } = useShellCommands();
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
  }));
  const settings = [
    ...(can("profile.self.read")
      ? [{ href: accountPaths.notifications, title: t("notifications.title"), icon: Bell }]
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
  return <CommandPalette open={open} pending={pending} groups={groups} onClose={onClose} />;
});
