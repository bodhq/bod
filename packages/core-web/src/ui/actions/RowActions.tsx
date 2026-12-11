import { Ellipsis } from "lucide-react";

import { useTranslation } from "../../i18n/runtime";
import { NavigationButton } from "../navigation/NavigationButton";
import { Popover } from "../overlays/Popover";
import { Button, type ButtonProps } from "./Button";

export interface RowAction {
  label: string;
  onClick: () => void;
  tone?: ButtonProps["tone"];
  disabled?: boolean;
  isLoading?: boolean;
}

export function RowActions({
  label,
  primary,
  actions,
}: {
  label: string;
  primary: RowAction;
  actions: RowAction[];
}) {
  const { t } = useTranslation();
  return (
    <div className="ui-row-actions">
      <Button
        size="sm"
        variant="secondary"
        onClick={primary.onClick}
        disabled={primary.disabled}
        isLoading={primary.isLoading}
      >
        {primary.label}
      </Button>
      {actions.length > 0 && (
        <Popover
          className="ui-row-action-popover"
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
            <div className="ui-row-action-menu">
              {actions.map((action) => (
                <Button
                  key={action.label}
                  variant="secondary"
                  tone={action.tone}
                  disabled={action.disabled}
                  isLoading={action.isLoading}
                  onClick={() => {
                    close();
                    action.onClick();
                  }}
                >
                  {action.label}
                </Button>
              ))}
            </div>
          )}
        </Popover>
      )}
    </div>
  );
}
