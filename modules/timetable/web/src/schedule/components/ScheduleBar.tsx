import type { ReactNode } from "react";

import {
  ChoiceGroup,
  DayNavigator,
  NavigationButton,
  useContainerMatch,
  useDisclosureDismiss,
  useTranslation,
} from "@bod/core";
import { Highlighter, Settings2 } from "lucide-react";
import { useRef } from "react";

const fullToolbar = (rem: number) => 34 * rem;

type Tool = "search" | "tools";

// pro rozvrh i jeho neaktivni nahled, akce a zkratky registruje az ScheduleToolbar.
export function ScheduleBar({
  date,
  daily,
  regular,
  mode,
  children,
  changes,
  printAction,
  active = false,
  expanded,
  onDate,
  navigate,
  onExpand,
  onVariant,
}: {
  date: string;
  daily: boolean;
  regular: boolean;
  mode: ReactNode;
  children?: ReactNode;
  changes: ReactNode;
  printAction: ReactNode;
  active?: boolean;
  expanded?: Tool | null;
  onDate?: (value: string) => void;
  navigate?: (step: number) => void;
  onExpand?: (name: Tool) => void;
  onVariant?: (value: boolean) => void;
}) {
  const { t } = useTranslation("timetable");
  const tools = useRef<HTMLButtonElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const compact = !useContainerMatch(bar, fullToolbar, "viewport");
  useDisclosureDismiss(
    expanded === "tools",
    tools,
    () => bar.current?.closest(".schedule-controls") ?? bar.current,
    () => onExpand?.("tools"),
  );
  const variant = (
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
        if (compact) tools.current?.focus({ preventScroll: true });
        onVariant?.(value === "regular");
      }}
    />
  );
  const secondary = (
    <>
      {printAction}
      <NavigationButton
        disabled={regular}
        aria-label={t("board.filter")}
        title={t("board.filter")}
        aria-pressed={!regular && active}
        aria-expanded={expanded === "search"}
        onClick={() => onExpand?.("search")}
      >
        <Highlighter size={17} />
      </NavigationButton>
    </>
  );
  return (
    <>
      <div ref={bar} className="schedule-tools" data-compact={compact || undefined}>
        <div className="schedule-period">
          <DayNavigator
            value={date}
            selection={daily ? "day" : "week"}
            onChange={(value) => onDate?.(value)}
            onStep={navigate}
            shortcuts={!!navigate}
          />
        </div>
        {children}
        <div className="schedule-modes">
          {!compact && variant}
          {mode}
        </div>
        <div className="schedule-icons">
          {changes}
          {!compact && secondary}
          <NavigationButton
            ref={tools}
            size={compact && regular ? "default" : undefined}
            aria-label={
              compact && regular ? `${t("board.regular")}, ${t("board.tools")}` : t("board.tools")
            }
            title={t("board.tools")}
            aria-expanded={expanded === "tools"}
            onClick={() => onExpand?.("tools")}
          >
            <Settings2 size={18} />
            {compact && regular && t("board.regular")}
          </NavigationButton>
        </div>
      </div>
      {compact && expanded === "tools" && (
        <div className="schedule-tools-extra">
          {variant}
          {secondary}
        </div>
      )}
    </>
  );
}
