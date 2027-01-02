import type { ReactNode } from "react";

import { DayPages, dateLabel, GroupCheckbox, useTranslation } from "@bod/core";

// pro vyber hodin v tridnici, zachovej vazbu na skutecny vyskyt.
export function LessonSelection({
  ids,
  lessonLimit,
  selected,
  disabled,
  onChange,
  label,
  clearLabel,
}: {
  ids: string[];
  lessonLimit: number;
  selected: string[];
  disabled: boolean;
  onChange: (ids: string[]) => void;
  label: string;
  clearLabel: string;
}) {
  const all = ids.length > 0 && ids.every((id) => selected.includes(id));
  const next = all
    ? selected.filter((id) => !ids.includes(id))
    : [...new Set([...selected, ...ids])];
  return (
    <GroupCheckbox
      checked={all}
      some={ids.some((id) => selected.includes(id))}
      label={all ? clearLabel : label}
      disabled={disabled || !ids.length || (!all && next.length > lessonLimit)}
      onChange={() => onChange(next)}
    />
  );
}

const startTime = (record: { starts_at: string | null }) => record.starts_at;

export function AttendanceDays<T extends { starts_at: string | null }>({
  records,
  lessonLimit,
  selected,
  selectable,
  onChange,
  disabled,
  children,
}: {
  records: readonly T[];
  lessonLimit: number;
  selected: string[];
  selectable: (record: T) => string | undefined;
  onChange?: (ids: string[]) => void;
  disabled: boolean;
  children: (rows: T[], day: string) => ReactNode;
}) {
  const { t } = useTranslation("classbook");
  return (
    <div className="ui-stack attendance-days">
      <DayPages items={records} instant={startTime} label={t("overview.byDays")}>
        {(day, rows) => {
          const ids = rows.map(selectable).filter((id): id is string => !!id);
          const date = day ? dateLabel(day) : t("copy.dateNotSpecified");
          return (
            <section key={day} aria-label={date}>
              <div className="attendance-day-header">
                <h4>{day ? <time dateTime={day}>{date}</time> : date}</h4>
                {day && ids.length > 1 && onChange && (
                  <LessonSelection
                    lessonLimit={lessonLimit}
                    ids={ids}
                    selected={selected}
                    disabled={disabled}
                    onChange={onChange}
                    label={t("review.selectDay")}
                    clearLabel={t("review.clearDay")}
                  />
                )}
              </div>
              {children(rows, day)}
            </section>
          );
        }}
      </DayPages>
    </div>
  );
}
