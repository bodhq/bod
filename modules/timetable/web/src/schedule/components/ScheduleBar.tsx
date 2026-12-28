import type { ReactNode, RefObject } from "react";

import {
  ChoiceGroup,
  DayNavigator,
  DisclosureSummary,
  NavigationButton,
  Popover,
  useContainerMatch,
  useTranslation,
} from "@bod/core";
import { Ellipsis, Search } from "lucide-react";
import { useRef } from "react";

const fullToolbar = (rem: number) => 34 * rem;

// pro rozvrh i jeho neaktivni nahled, akce a zkratky registruje az ScheduleToolbar.
export function ScheduleBar({
  date,
  daily,
  regular,
  mode,
  children,
  changes,
  printAction,
  actions,
  search,
  searchRef,
  hasPicker,
  onDate,
  navigate,
  onVariant,
}: {
  date: string;
  daily: boolean;
  regular: boolean;
  mode: ReactNode;
  children?: ReactNode;
  changes: ReactNode;
  printAction: ReactNode;
  actions?: ReactNode;
  search?: (close: () => void) => ReactNode;
  searchRef?: RefObject<HTMLButtonElement | null>;
  hasPicker?: boolean;
  onDate?: (value: string) => void;
  navigate?: (step: number) => void;
  onVariant?: (value: boolean) => void;
}) {
  const { t } = useTranslation("timetable");
  const bar = useRef<HTMLDivElement>(null);
  const compact = !useContainerMatch(bar, fullToolbar, "viewport");
  const variant = (close?: () => void) => (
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
        close?.();
        onVariant?.(value === "regular");
      }}
    />
  );
  return (
    <div ref={bar} className="schedule-tools ui-filter-surface" data-compact={compact || undefined}>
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
        {!compact && variant()}
        {mode}
      </div>
      <div className="schedule-icons ui-field-actions">
        {changes}
        <Popover
          lazy
          align="end"
          className="schedule-options"
          label={t("board.filter")}
          triggerRef={searchRef}
          trigger={(props) => (
            <NavigationButton
              {...props}
              aria-label={t("board.filter")}
              title={t("board.filter")}
              disabled={regular || !search}
            >
              <Search size={18} />
            </NavigationButton>
          )}
        >
          {(close) => search?.(close)}
        </Popover>
        <Popover
          align="end"
          label={t("board.tools")}
          className="schedule-action-menu"
          trigger={(props) => (
            <NavigationButton
              {...props}
              disabled={!actions}
              aria-label={t("board.tools")}
              title={t("board.tools")}
            >
              <Ellipsis size={18} />
            </NavigationButton>
          )}
        >
          {(close) => (
            <div className="ui-stack" data-spacing="related">
              {compact && <div className="schedule-menu-view">{variant(close)}</div>}
              <div className="schedule-menu-actions">
                {actions}
                {printAction}
              </div>
              <details>
                <DisclosureSummary>{t("board.shortcuts")}</DisclosureSummary>
                <p>
                  {t("board.keys")}
                  {hasPicker && ` ${t("board.pickerKeys")}`}
                </p>
              </details>
            </div>
          )}
        </Popover>
      </div>
    </div>
  );
}
