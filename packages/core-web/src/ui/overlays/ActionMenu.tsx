import type { ComponentProps, ReactNode } from "react";
import type { ButtonProps } from "../actions/Button";
import type { MenuContext } from "./context-menu";

import { Copy, ExternalLink, Link2 } from "lucide-react";

import { useTranslation } from "../../i18n/runtime";
import { cn } from "../../utils";
import { toast } from "../feedback/toast";
import { NavigationButton } from "../navigation/NavigationButton";
import { tabStops } from "./focus";
import { Popover } from "./Popover";

// pro vedlejsi akce jednoho spoustece, castou akci nech viditelnou.
export function ActionDropdown({
  children,
  ...props
}: Omit<ComponentProps<typeof Popover>, "size">) {
  return (
    <Popover {...props} size="compact">
      {(close, context) => (
        <ActionMenu label={props.label}>
          {context && (context.selection || context.href) && (
            <ContextItems context={context} close={close} />
          )}
          {children(close, context)}
        </ActionMenu>
      )}
    </Popover>
  );
}

// pro kopirovani hodnoty z nabidky, pro jine operace pouzij MenuAction.
export function CopyMenuAction({
  label,
  text,
  close,
  link = false,
}: {
  label: string;
  text: string;
  close: () => void;
  link?: boolean;
}) {
  const { t } = useTranslation();
  if (!navigator.clipboard?.writeText) return null;
  const Icon = link ? Link2 : Copy;
  return (
    <MenuAction
      aria-label={label}
      onClick={async () => {
        close();
        try {
          await navigator.clipboard.writeText(text);
          toast.success(t("context.copied"));
        } catch {
          toast.error(t("context.copyFailed"));
        }
      }}
    >
      <Icon size={18} aria-hidden="true" />
      {label}
    </MenuAction>
  );
}

function ContextItems({
  context: { selection, href },
  close,
}: {
  context: MenuContext;
  close: () => void;
}) {
  const { t } = useTranslation();
  return (
    <>
      {selection && (
        <CopyMenuAction label={t("context.copySelection")} text={selection} close={close} />
      )}
      {href && (
        <>
          <CopyMenuAction label={t("context.copyLink")} text={href} close={close} link />
          <MenuAction
            aria-label={t("context.openLink")}
            onClick={() => {
              close();
              window.open(href, "_blank", "noopener,noreferrer");
            }}
          >
            <ExternalLink size={18} aria-hidden="true" />
            {t("context.openLink")}
          </MenuAction>
        </>
      )}
    </>
  );
}

// pro seznam prikazu, pro vyber hodnoty pouzij Select.
export function ActionMenu({
  children,
  label,
  orientation = "vertical",
  compact = false,
  className,
}: {
  children: ReactNode;
  label: string;
  orientation?: "vertical" | "horizontal";
  compact?: boolean;
  className?: string;
}) {
  return (
    <fieldset
      aria-label={label}
      className={cn("ui-action-menu", className)}
      data-orientation={orientation}
      data-compact={orientation === "horizontal" && compact ? true : undefined}
      onKeyDown={(event) => {
        if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
        const [back, forward] =
          orientation === "vertical" ? ["ArrowUp", "ArrowDown"] : ["ArrowLeft", "ArrowRight"];
        if (![back, forward, "Home", "End"].includes(event.key)) return;
        const items = tabStops(event.currentTarget).filter(
          (item) =>
            item.matches('button:not([aria-disabled="true"])') &&
            item.closest(".ui-action-menu, [popover]") === event.currentTarget,
        );
        if (!items.length) return;
        const index = items.indexOf(document.activeElement as HTMLElement);
        if (index < 0) return;
        event.preventDefault();
        const next =
          event.key === "Home"
            ? 0
            : event.key === "End"
              ? items.length - 1
              : (index + (event.key === forward ? 1 : -1) + items.length) % items.length;
        items[next]?.focus();
      }}
    >
      {children}
    </fieldset>
  );
}

// pro jeden prikaz v nabidce, mimo nabidku pouzij NavigationButton nebo Button.
export function MenuAction({
  tone = "default",
  className,
  ...props
}: ComponentProps<typeof NavigationButton> & { tone?: "default" | ButtonProps["tone"] }) {
  return (
    <NavigationButton
      {...props}
      size="default"
      data-tone={tone}
      className={cn("ui-menu-action", className)}
    />
  );
}
