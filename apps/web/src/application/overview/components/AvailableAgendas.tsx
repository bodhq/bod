import type { OverviewModel } from "../hooks/useOverview";

import { EmptyState, NavList, Panel, PanelHeader, useTranslation } from "@bod/core";

export function AvailableAgendas({ model }: { model: OverviewModel }) {
  const { t } = useTranslation("overview");
  return (
    <Panel surface="card" stack="compact">
      <PanelHeader title={t("account.agendas")} />
      {model.links.length ? (
        <NavList ariaLabel={t("account.agendas")} items={model.links} />
      ) : (
        <EmptyState title={t("account.empty")} />
      )}
    </Panel>
  );
}
