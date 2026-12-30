import type { Row } from "@bod/core";
import type { PointerEvent } from "react";
import type { useTimetableStudio } from "./useTimetableStudio";

import { usePointerDrag, useScrollEdges, useTranslation } from "@bod/core";
import { useRef } from "react";

type Studio = ReturnType<typeof useTimetableStudio>;
type Source = { kind: "entry" | "assignment"; id: unknown; revision: string; week: unknown };

export function useLessonDrag(
  studio: Studio,
  enabled: boolean,
  showCalendar: () => void,
  restore: () => void,
) {
  const { t } = useTranslation("timetable");
  const { active, start, target } = usePointerDrag<Source>();
  const notice = useRef<HTMLSpanElement>(null);
  const noticeRef = useScrollEdges(notice);
  const revision = studio.data.overview?.revision;
  const week = studio.week?.id;
  const available = enabled && studio.writable && !studio.selected && !!revision && !!week;
  const current =
    available && active?.week === week && active?.revision === revision ? active : undefined;
  const entry =
    current?.kind === "entry"
      ? studio.visibleEntries.find((row) => row.id === current.id && !row.is_locked)
      : undefined;
  const assignment =
    current?.kind === "assignment"
      ? studio.backlog.find((row) => row.id === current.id)
      : undefined;
  const begin = (event: PointerEvent<HTMLElement>, kind: Source["kind"], row: Row) => {
    if (!available || !revision || row.is_locked) return;
    const teaching =
      kind === "assignment"
        ? row
        : studio.assignments.find((item) => item.id === row.teaching_assignment_id);
    if (!teaching) return;
    const hint = t(kind === "assignment" ? "board.addDrop" : "board.drop");
    const workbench = event.currentTarget.closest(".planner-workbench");
    const switching = kind === "assignment" && workbench?.getAttribute("data-pane") === "work";
    let hovered: HTMLInputElement | null = null;
    let timer: number | undefined;
    start(event, { kind, id: row.id, revision, week }, studio.label(teaching), {
      onStart: switching ? showCalendar : undefined,
      onCancel: switching ? restore : undefined,
      onHint: (text) => {
        if (notice.current && notice.current.textContent !== (text || hint))
          notice.current.textContent = text || hint;
      },
      onHover: (element) => {
        const day =
          element instanceof HTMLInputElement &&
          workbench?.contains(element) &&
          element.closest(".timetable-day-picker")
            ? element
            : null;
        if (day === hovered) return;
        window.clearTimeout(timer);
        hovered = day;
        if (day && !day.checked)
          timer = window.setTimeout(() => {
            if (day.isConnected) day.click();
          }, 400);
      },
    });
  };
  return {
    entry,
    assignment,
    notice: noticeRef,
    target,
    start: (event: PointerEvent<HTMLElement>, row: Row) => begin(event, "entry", row),
    startAssignment: available
      ? (event: PointerEvent<HTMLElement>, id: string) => {
          const row = studio.backlog.find((item) => item.id === id);
          if (row) begin(event, "assignment", row);
        }
      : undefined,
  };
}
