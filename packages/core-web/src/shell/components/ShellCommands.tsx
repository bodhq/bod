import type { NavigationItem } from "../navigation";

import { Bell, Search } from "lucide-react";
import { memo, type ReactNode, useContext } from "react";

import { useAccountNavigation } from "../../account/layout/AccountNavigation";
import { accountPaths } from "../../account/navigation";
import { usePermissions } from "../../auth/hooks/usePermissions";
import { useTranslation } from "../../i18n/runtime";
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
  return (
    <Tooltip label={t("palette.title")} disabled={!compact || mobile} side="right">
      <NavigationButton
        className={mobile ? "mobile-shell-search" : "sidebar-search"}
        {...(mobile
          ? { size: "icon" as const, "aria-label": t("palette.title") }
          : { size: "default" as const, "aria-label": compact ? t("palette.title") : undefined })}
        aria-keyshortcuts="Control+k Meta+k"
        aria-haspopup="dialog"
        disabled={!show}
        onClick={show ?? undefined}
      >
        <Search aria-hidden="true" />
        {!mobile && (
          <span className="nav-label">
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
