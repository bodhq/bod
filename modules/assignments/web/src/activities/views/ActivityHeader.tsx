import type { ReactNode } from "react";

import { Button, CreateButton, PanelHeader, PanelToolbar, useTranslation } from "@bod/core";
import { RefreshCw } from "lucide-react";

type Props = {
  children: ReactNode;
  title: string;
  description: string;
  createLabel: string;
  create?: () => void;
  refresh: () => void;
  busy: boolean;
  disabled?: boolean;
};

export function ActivityHeader({
  children,
  title,
  description,
  createLabel,
  create,
  refresh,
  busy,
  disabled,
}: Props) {
  const { t } = useTranslation("assignments");
  return (
    <>
      <PanelHeader variant="page" title={title} description={description} />
      <div className="ui-view-filters">
        <PanelToolbar>
          {children}
          <div className="ui-field-actions">
            <Button
              size="icon"
              variant="secondary"
              title={t("host.refresh")}
              aria-label={t("host.refresh")}
              disabled={disabled}
              isLoading={busy}
              onClick={refresh}
            >
              <RefreshCw size={18} aria-hidden="true" />
            </Button>
            {create && <CreateButton onClick={create}>{createLabel}</CreateButton>}
          </div>
        </PanelToolbar>
      </div>
    </>
  );
}
