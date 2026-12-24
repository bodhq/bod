import type { ReactNode } from "react";
import type { useCalendarPeriod } from "../hooks/useCalendarPeriod";

import {
  AgendaMonth,
  addDays,
  ChoiceGroup,
  CreateButton,
  DatePicker,
  DateRangePicker,
  ModuleLayout,
  NavigationButton,
  Panel,
  PanelHeader,
  PanelToolbar,
  usePermissions,
  useTranslation,
} from "@bod/core";
import { ChevronLeft, ChevronRight } from "lucide-react";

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
  const canWrite = can("calendar.write");
  const {
    calendar,
    selected,
    monthly,
    range,
    showMonth,
    chooseDay,
    presets,
    active,
    day,
    setRange,
    shift,
  } = period;
  return (
    <ModuleLayout title={t("pageTitle")}>
      <Panel className="ui-stack calendar-program">
        <PanelHeader
          variant="page"
          title={t("agenda")}
          description={can("calendar.manage") && !canWrite ? t("events.manageOnly") : undefined}
          actions={
            canWrite && (
              <CreateButton disabled={!create} onClick={create}>
                {t("newEvent")}
              </CreateButton>
            )
          }
        />
        <PanelToolbar>
          <ChoiceGroup
            variant="filter"
            layout="wrap"
            stretch={false}
            label={t("range")}
            options={[
              { value: "month", label: t("month") },
              ...presets,
              { value: "range", label: t("custom") },
            ]}
            value={monthly ? "month" : (active?.value ?? "range")}
            onChange={(value) =>
              value === "month"
                ? showMonth(day)
                : setRange(
                    value === "range"
                      ? calendar
                      : { from: day, to: addDays(day, Number(value) - 1) },
                  )
            }
          />
          <div className="calendar-range">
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
                onChange={setRange}
                max={addDays(range.from, 364)}
              />
            )}
            <NavigationButton
              size="default"
              title={t("previousPeriod")}
              aria-label={t("previousPeriod")}
              onClick={() => shift(-1)}
            >
              <ChevronLeft size={18} />
              <span className="calendar-direction">{t("previous")}</span>
            </NavigationButton>
            <NavigationButton
              size="default"
              title={t("nextPeriod")}
              aria-label={t("nextPeriod")}
              onClick={() => shift(1)}
            >
              <span className="calendar-direction">{t("next")}</span>
              <ChevronRight size={18} />
            </NavigationButton>
          </div>
        </PanelToolbar>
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
