import { Ellipsis, Loader2 } from "lucide-react";

import { useTranslation } from "../../i18n/runtime";
import { NavigationButton } from "../navigation/NavigationButton";
import { ActionDropdown, MenuAction } from "../overlays/ActionMenu";
import { Button, type ButtonProps } from "./Button";

export interface RowAction {
  label: string;
  onClick: () => void;
  tone?: ButtonProps["tone"];
  disabled?: boolean;
  isLoading?: boolean;
}

// pro vedlejsi operace jednoho radku, hlavni akci ponech primo viditelnou.
export function RowActions({
  label,
  primary,
  actions,
}: {
  label: string;
  primary?: RowAction;
  actions: RowAction[];
}) {
  const { t } = useTranslation();
  return (
    <div className="ui-row-actions" data-menu-only={!primary || undefined}>
      {primary && (
        <Button
          size="sm"
          variant="secondary"
          onClick={primary.onClick}
          disabled={primary.disabled}
          isLoading={primary.isLoading}
        >
          {primary.label}
        </Button>
      )}
      {actions.length > 0 && (
        <ActionDropdown
          lazy
          contextual
          align="end"
          label={t("copy.labelValue", { label: t("common.actions"), value: label })}
          trigger={(props) => (
            <NavigationButton
              {...props}
              aria-label={t("copy.labelValue", { label: t("common.actions"), value: label })}
            >
              <Ellipsis aria-hidden="true" />
            </NavigationButton>
          )}
        >
          {(close) => (
            <RowActionItems
              primary={primary}
              actions={primary ? [primary, ...actions] : actions}
              close={close}
            />
          )}
        </ActionDropdown>
      )}
    </div>
  );
}

// pro polozky existujici nabidky radku, nevkladej dalsi RowActions.
export function RowActionItems({
  primary,
  actions,
  close,
}: {
  primary?: RowAction;
  actions: RowAction[];
  close: () => void;
}) {
  return (
    <>
      {actions.map((action) => (
        <MenuAction
          className={action === primary ? "ui-context-only" : undefined}
          key={action.label}
          aria-label={action.label}
          tone={action.tone}
          disabled={action.disabled || action.isLoading}
          aria-busy={action.isLoading || undefined}
          onClick={() => {
            close();
            action.onClick();
          }}
        >
          {action.isLoading && <Loader2 size={18} className="animate-spin" aria-hidden="true" />}
          {action.label}
        </MenuAction>
      ))}
    </>
  );
}
