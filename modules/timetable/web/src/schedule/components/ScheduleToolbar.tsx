import type { ReactNode } from "react";
import type { ScopeModel } from "../entities";

import {
  Checkbox,
  ChoiceGroup,
  DatePicker,
  Input,
  NavigationButton,
  today,
  usePageCommands,
  useTranslation,
} from "@bod/core";
import {
  CalendarCheck,
  ChevronLeft,
  ChevronRight,
  Highlighter,
  Search,
  Settings2,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";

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
  const navigate = (step: number) => onShift(step * (daily && !regular ? 1 : 7));
  const openPicker = () => picker.current?.querySelector("button")?.click();
  const active = !!(filter.term.trim() || filter.changes);
  const before = t(daily && !regular ? "board.prevDay" : "board.earlier"),
    after = t(daily && !regular ? "board.nextDay" : "board.later");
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
          "input,textarea,select,[contenteditable=true],[role=combobox],[role=textbox]",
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
      <div className="schedule-tools" data-day-only={!mode || undefined}>
        <div className="schedule-period" data-week={!daily || regular || undefined}>
          <NavigationButton
            aria-label={before}
            title={before}
            aria-keyshortcuts="PageUp"
            onClick={() => navigate(-1)}
          >
            <ChevronLeft size={18} />
          </NavigationButton>
          <DatePicker
            selection={daily && !regular ? "day" : "week"}
            required
            value={date}
            onChange={onDate}
          />
          <NavigationButton
            aria-label={after}
            title={after}
            aria-keyshortcuts="PageDown"
            onClick={() => navigate(1)}
          >
            <ChevronRight size={18} />
          </NavigationButton>
          <NavigationButton
            size="default"
            aria-label={t("board.jump")}
            title={t("board.jump")}
            aria-keyshortcuts="Alt+T"
            onClick={jump}
          >
            <CalendarCheck className="schedule-today-icon" size={18} />
            <span className="schedule-today-label">{t("copy.today")}</span>
          </NavigationButton>
        </div>
        {child}
        {entity && <SchedulePicker model={entity} button={picker} />}
        <div className="schedule-modes">
          <ChoiceGroup
            variant="filter"
            stretch={false}
            label={t("board.variant")}
            value={regular ? "regular" : "actual"}
            options={[
              { value: "actual", label: t("board.actual") },
              { value: "regular", label: t("board.regular") },
            ]}
            onChange={(value) => {
              onVariant(value === "regular");
              setExpanded(null);
            }}
          />
          {mode}
          <div className="schedule-icons">
            {changes}
            {printAction}
            {!regular && (
              <NavigationButton
                aria-label={t("board.filter")}
                title={t("board.filter")}
                aria-pressed={active}
                aria-expanded={expanded === "search"}
                onClick={() => setExpanded(expanded === "search" ? null : "search")}
              >
                <Highlighter size={17} />
              </NavigationButton>
            )}
            <NavigationButton
              aria-label={t("board.tools")}
              title={t("board.tools")}
              aria-expanded={expanded === "tools"}
              onClick={() => setExpanded(expanded === "tools" ? null : "tools")}
            >
              <Settings2 size={18} />
            </NavigationButton>
          </div>
        </div>
      </div>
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
