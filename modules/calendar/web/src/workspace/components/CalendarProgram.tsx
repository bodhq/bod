import type { ReactNode } from "react";
import type { useCalendarPeriod } from "../hooks/useCalendarPeriod";

import {
  AgendaMonth,
  ChoiceGroup,
  CreateButton,
  DatePicker,
  DateRangePicker,
  ModuleLayout,
  Panel,
  PanelHeader,
  PanelToolbar,
  PeriodNavigator,
  usePermissions,
  useTranslation,
} from "@bod/core";

import { useEventEditor } from "../../events/hooks/useEventEditor";
import "../../styles.css";

// pri nacitani zachovej vybrane obdobi a ovladace, nahrad jen seznam udalosti.
export function CalendarProgram({
  period,
  entries,
  create,
  children,
  continuation,
}: {
  period: ReturnType<typeof useCalendarPeriod>;
  entries: string[];
  create?: () => void;
  children: ReactNode;
  continuation?: ReactNode;
}) {
  const { t } = useTranslation("calendar");
  const can = usePermissions();
  const canWrite = useEventEditor();
  const { calendar, selected, monthly, showMonth, chooseDay } = period;
  return (
    <ModuleLayout title={t("pageTitle")}>
      <Panel className="ui-stack calendar-program">
        <PanelHeader
          variant="page"
          title={t("agenda")}
          description={
            can("calendar.manage") && !canWrite ? t("events.manageOnly") : t("agendaHint")
          }
        />
        <CalendarToolbar period={period} canWrite={canWrite} create={create} />
        {monthly ? (
          <AgendaMonth
            externalPicker
            month={calendar.from}
            day={selected}
            entries={entries}
            onMonth={showMonth}
            onDay={(date) => (date ? showMonth(date, date) : chooseDay(""))}
          >
            {children}
          </AgendaMonth>
        ) : (
          <>
            {children}
            {continuation}
          </>
        )}
      </Panel>
    </ModuleLayout>
  );
}

export function CalendarToolbar({
  period,
  canWrite,
  create,
}: {
  period: ReturnType<typeof useCalendarPeriod>;
  canWrite: boolean;
  create?: () => void;
}) {
  const { t } = useTranslation("calendar");
  const {
    calendar,
    selected,
    monthly,
    range,
    showMonth,
    chooseDay,
    presets,
    day,
    setRange,
    shift,
  } = period;
  return (
    <PanelToolbar
      actions={
        canWrite && (
          <CreateButton disabled={!create} onClick={create}>
            {t("newEvent")}
          </CreateButton>
        )
      }
    >
      <ChoiceGroup
        variant="filter"
        layout="grid"
        label={t("range")}
        options={[
          { value: "month", label: t("month") },
          { value: "range", label: t("periodList") },
        ]}
        value={monthly ? "month" : "range"}
        onChange={(value) =>
          value === "month" ? showMonth(range.from || day) : setRange(calendar)
        }
      />
      <div className="calendar-range">
        <PeriodNavigator before={t("previousPeriod")} after={t("nextPeriod")} step={shift}>
          {monthly ? (
            <DatePicker
              aria-label={t("range")}
              emptyMonth={calendar.from}
              value={selected}
              onChange={(date) => (date ? showMonth(date, date) : chooseDay(""))}
            />
          ) : (
            <DateRangePicker
              aria-label={t("range")}
              value={range}
              presets={presets}
              onChange={setRange}
              maxDays={365}
            />
          )}
        </PeriodNavigator>
      </div>
    </PanelToolbar>
  );
}
