import type { ReactNode } from "react";

import { ChoiceGroup, DayNavigator, NavigationButton, useTranslation } from "@bod/core";
import { Highlighter, Settings2 } from "lucide-react";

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
  return (
    <div className="schedule-tools">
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
        <ChoiceGroup
          variant="filter"
          stretch={false}
          label={t("board.variant")}
          value={regular ? "regular" : "actual"}
          options={[
            { value: "actual", label: t("board.actual") },
            { value: "regular", label: t("board.regular") },
          ]}
          onChange={(value) => onVariant?.(value === "regular")}
        />
        {mode}
      </div>
      <div className="schedule-icons">
        {changes}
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
        <NavigationButton
          aria-label={t("board.tools")}
          title={t("board.tools")}
          aria-expanded={expanded === "tools"}
          onClick={() => onExpand?.("tools")}
        >
          <Settings2 size={18} />
        </NavigationButton>
      </div>
    </div>
  );
}
