import type { ReactNode } from "react";
import type { ScopeModel } from "../entities";

import {
  Checkbox,
  Input,
  NavigationButton,
  today,
  usePageCommands,
  useTranslation,
} from "@bod/core";
import { CalendarCheck, ChevronLeft, ChevronRight, Highlighter, Search, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { ScheduleBar } from "./ScheduleBar";
import { SchedulePicker } from "./SchedulePicker";

type Highlight = { term: string; changes: boolean };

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
  filter: Highlight;
  onFilter: (value: Highlight) => void;
  matches: number;
  onMatch: (direction: 1 | -1) => void;
  total: number;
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
  filter,
  onFilter,
  matches,
  onMatch,
  total,
}: Props) {
  const { t } = useTranslation("timetable");
  const [expanded, setExpanded] = useState<"search" | "tools" | null>(null);
  const picker = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const jump = () => onDate(today());
  const navigate = (step: number) => onShift(step * (daily ? 1 : 7));
  const openPicker = () => picker.current?.querySelector("button")?.click();
  const active = !!(filter.term.trim() || filter.changes);
  usePageCommands([
    { id: "schedule-today", title: t("board.jump"), icon: CalendarCheck, run: jump },
    ...(entity
      ? [{ id: "schedule-picker", title: t("board.search"), icon: Search, run: openPicker }]
      : []),
    ...(!regular
      ? [
          {
            id: "schedule-highlight",
            title: t("board.filter"),
            icon: Highlighter,
            run: () => setExpanded("search"),
          },
        ]
      : []),
  ]);
  useEffect(() => {
    if (expanded === "search") search.current?.focus({ preventScroll: true });
  }, [expanded]);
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
  const reset = () => onFilter({ term: "", changes: false });
  return (
    <>
      <ScheduleBar
        date={date}
        daily={daily}
        regular={regular}
        mode={mode}
        changes={changes}
        printAction={printAction}
        active={active}
        expanded={expanded}
        onDate={onDate}
        navigate={navigate}
        onExpand={(name) => setExpanded(expanded === name ? null : name)}
        onVariant={(value) => {
          onVariant(value);
          setExpanded(null);
        }}
      >
        {child}
        {entity && <SchedulePicker model={entity} button={picker} />}
      </ScheduleBar>
      {expanded === "tools" && (
        <div className="schedule-tools-extra">
          {actions}
          <p className="text-sm">
            {t("board.keys")}
            {entity && ` ${t("board.pickerKeys")}`}
          </p>
        </div>
      )}
      {!regular && (expanded === "search" || active) && (
        <div className="schedule-tools-extra">
          {expanded === "search" && (
            <>
              <Input
                ref={search}
                type="search"
                aria-label={t("board.find")}
                placeholder={t("board.find")}
                value={filter.term}
                onChange={(event) => onFilter({ ...filter, term: event.target.value })}
                onKeyDown={(event) => {
                  if (
                    event.key === "Enter" &&
                    active &&
                    matches &&
                    !event.nativeEvent.isComposing
                  ) {
                    event.preventDefault();
                    onMatch(event.shiftKey ? -1 : 1);
                  }
                  if (event.key === "Escape") {
                    reset();
                    setExpanded(null);
                  }
                }}
              />
              <Checkbox
                label={t("board.onlyChanges")}
                checked={filter.changes}
                onChange={(event) => onFilter({ ...filter, changes: event.target.checked })}
              />
            </>
          )}
          {active && (
            <>
              <span role="status">{t("board.results", { count: matches, total })}</span>
              {matches > 0 && (
                <>
                  {matches > 1 && (
                    <NavigationButton
                      title={t("board.previousMatch")}
                      aria-label={t("board.previousMatch")}
                      onClick={() => onMatch(-1)}
                    >
                      <ChevronLeft size={17} />
                    </NavigationButton>
                  )}
                  <NavigationButton
                    size="default"
                    aria-label={t(matches === 1 ? "board.showMatch" : "board.nextMatch")}
                    onClick={() => onMatch(1)}
                  >
                    {t(matches === 1 ? "board.showMatch" : "board.nextMatch")}
                    <ChevronRight size={17} />
                  </NavigationButton>
                </>
              )}
              <NavigationButton size="default" aria-label={t("board.reset")} onClick={reset}>
                <X size={15} />
                {t("board.reset")}
              </NavigationButton>
            </>
          )}
        </div>
      )}
    </>
  );
}
