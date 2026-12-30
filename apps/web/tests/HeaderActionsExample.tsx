import { Panel, PanelHeader, useTranslation } from "@bod/core";
import { useState } from "react";

import "../../../modules/calendar/web/src/i18n";
import { CalendarToolbar } from "../../../modules/calendar/web/src/workspace/components/CalendarProgram";
import { useCalendarPeriod } from "../../../modules/calendar/web/src/workspace/hooks/useCalendarPeriod";

export default function HeaderActionsExample() {
  const period = useCalendarPeriod();
  const { t } = useTranslation("calendar");
  const [created, setCreated] = useState(false);
  return (
    <div className="module-layout">
      <header className="module-topbar" />
      <main className="app-page module-layout-content">
        <Panel stack className="calendar-program">
          <PanelHeader variant="page" title={t("agenda")} description={t("agendaHint")} />
          <CalendarToolbar period={period} canWrite create={() => setCreated(true)} />
          {created && <output>{t("agenda")}</output>}
        </Panel>
      </main>
    </div>
  );
}
