import type { ReactNode } from "react";

import { ModuleLayout, useTranslation } from "@bod/core";

import "../overview.css";

export function OverviewLayout({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  return (
    <ModuleLayout title={t("nav.overview")} variant="wide" className="overview">
      <div className="ui-stack">{children}</div>
    </ModuleLayout>
  );
}

export function OverviewColumns({ main, side }: { main?: ReactNode; side?: ReactNode }) {
  return (
    <div className="ui-split overview-columns">
      {main && <div className="ui-stack">{main}</div>}
      {side && <div className="ui-stack ui-context-pane">{side}</div>}
    </div>
  );
}
