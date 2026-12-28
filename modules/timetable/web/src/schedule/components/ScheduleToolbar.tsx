import type { ReactNode } from "react";
import type { BoardLesson } from "../board-lesson";
import type { ScopeModel } from "../entities";

import { today, usePageCommands, useTranslation } from "@bod/core";
import { CalendarCheck, Search } from "lucide-react";
import { useEffect, useRef } from "react";

import { LessonSearch } from "./LessonSearch";
import { ScheduleBar } from "./ScheduleBar";
import { SchedulePicker } from "./SchedulePicker";

type Props = {
  date: string;
  onDate: (day: string) => void;
  onShift: (delta: number) => void;
  daily: boolean;
  mode: ReactNode;
  entity?: ScopeModel;
  child?: ReactNode;
  changes?: ReactNode;
  printAction?: ReactNode;
  regular: boolean;
  onVariant: (value: boolean) => void;
  actions: ReactNode;
  prioritizeToday: boolean;
  lessons: readonly BoardLesson[];
  onChoose: (lesson: BoardLesson) => void;
  status: (lesson: BoardLesson) => string | undefined;
};

export function ScheduleToolbar({
  date,
  onDate,
  onShift,
  daily,
  mode,
  entity,
  child,
  changes,
  printAction,
  regular,
  onVariant,
  actions,
  prioritizeToday,
  lessons,
  onChoose,
  status,
}: Props) {
  const { t } = useTranslation("timetable");
  const picker = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLButtonElement>(null);
  const jump = () => onDate(today());
  const navigate = (step: number) => onShift(step * (daily ? 1 : 7));
  const openPicker = () => picker.current?.querySelector("button")?.click();
  usePageCommands([
    { id: "schedule-today", title: t("board.jump"), icon: CalendarCheck, run: jump },
    ...(entity
      ? [{ id: "schedule-picker", title: t("board.search"), icon: Search, run: openPicker }]
      : []),
    ...(!regular
      ? [
          {
            id: "schedule-find-lesson",
            title: t("board.filter"),
            icon: Search,
            run: () => search.current?.click(),
          },
        ]
      : []),
  ]);
  useEffect(() => {
    function keys(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        event.isComposing ||
        document.querySelector("dialog[open],:popover-open,[role=listbox],[role=menu]")
      )
        return;
      const target = event.target;
      if (
        !(target instanceof HTMLElement) ||
        target.closest(
          "input:not([type=radio]),textarea,select,[contenteditable=true],[role=combobox],[role=textbox]",
        )
      )
        return;
      if (event.altKey && event.code === "KeyT") jump();
      else if (event.altKey && event.code === "KeyS" && entity) openPicker();
      else if (
        !event.altKey &&
        (target === document.body || target.closest(".timetable-workspace")) &&
        (event.key === "PageUp" || event.key === "PageDown")
      )
        navigate(event.key === "PageUp" ? -1 : 1);
      else return;
      event.preventDefault();
    }
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  });
  return (
    <ScheduleBar
      date={date}
      daily={daily}
      regular={regular}
      mode={mode}
      changes={changes}
      printAction={printAction}
      onDate={onDate}
      navigate={navigate}
      onVariant={onVariant}
      searchRef={search}
      search={
        lessons.length
          ? (close) => (
              <LessonSearch
                prioritizeToday={prioritizeToday}
                lessons={lessons}
                status={status}
                onChoose={(lesson) => {
                  close();
                  onChoose(lesson);
                }}
              />
            )
          : undefined
      }
      actions={actions}
      hasPicker={!!entity}
    >
      {child}
      {entity && <SchedulePicker model={entity} button={picker} />}
    </ScheduleBar>
  );
}
