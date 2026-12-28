import type { RefObject } from "react";
import type { TimetablePeriod } from "./TimetableGrid";

import { Tooltip, useSchoolClock, useTranslation } from "@bod/core";
import { useLayoutEffect } from "react";

import { clockMinutes } from "../bell-schedule";

export function SchoolClock({
  root,
  periods,
  range,
}: {
  root: RefObject<HTMLDivElement | null>;
  periods: TimetablePeriod[];
  range: string;
}) {
  const clock = useSchoolClock();
  const { t } = useTranslation("timetable");
  const day = clock?.day ?? "",
    time = clock?.time ?? "";
  const active = periods.filter((p) => p.start <= time && time < p.end);
  const between = periods.some((p) => p.end <= time) && periods.some((p) => p.start > time);
  useLayoutEffect(() => {
    const surface = root.current;
    if (!surface || !day) return;
    const touched: HTMLElement[] = [];
    for (const item of surface.querySelectorAll<HTMLElement>("[data-school-day]")) {
      if (item.dataset.schoolDay !== day) continue;
      item.dataset.today = "true";
      touched.push(item);
      const period = active.find((p) => p.id === item.dataset.period);
      if (
        !period ||
        item.hasAttribute("data-empty") ||
        !item.querySelector(".timetable-lesson:not([data-cancelled])")
      )
        continue;
      const duration = clockMinutes(period.end) - clockMinutes(period.start);
      if (duration <= 0) continue;
      const progress = (clockMinutes(time) - clockMinutes(period.start)) / duration;
      item.dataset.currentCell = "true";
      item.setAttribute("aria-current", "time");
      item.style.setProperty("--period-progress", `${progress * 100}%`);
      if (item instanceof HTMLTableCellElement) {
        const heading = item.closest("table")?.tHead?.rows[0]?.cells[item.cellIndex];
        if (heading) {
          heading.dataset.currentPeriod = "true";
          heading.style.setProperty("--period-progress", `${progress * 100}%`);
          touched.push(heading);
        }
      }
      const bar = item.querySelector("progress");
      if (bar) bar.value = progress;
    }
    return () => {
      for (const element of touched) {
        delete element.dataset.today;
        delete element.dataset.currentCell;
        delete element.dataset.currentPeriod;
        element.removeAttribute("aria-current");
        element.style.removeProperty("--period-progress");
      }
    };
  }, [root, active, day, time]);
  if (!range.split(",").includes(day) || (!active.length && !between)) return null;
  return (
    <Tooltip label={t("copy.currentSchoolTimeEuropePrague")}>
      <time dateTime={`${day}T${time}`}>
        {time}
        {!active.length && ` ${t("copy.break2")}`}
      </time>
    </Tooltip>
  );
}
