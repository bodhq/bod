import type { ReactNode } from "react";

import { Checkbox, dateLabel, timeLabel, useTranslation, ValueText } from "@bod/core";

import { AttendanceDays } from "./AttendanceDays";

interface Lesson {
  starts_at: string | null;
  ends_at: string | null;
  subject_name: string;
}

// pro vypis hodin dochazky, pro delku pouzij AttendanceDuration.
export function AttendanceHours<T extends Lesson>({
  items,
  lessonLimit,
  selected,
  getId,
  canSelect,
  onChange,
  disabled,
  children,
}: {
  items: T[];
  lessonLimit: number;
  selected: string[];
  getId: (row: T) => string;
  canSelect: (row: T) => boolean;
  onChange?: (ids: string[]) => void;
  disabled: boolean;
  children: (row: T) => ReactNode;
}) {
  const { t } = useTranslation("classbook");
  const selectable = (row: T) => (canSelect(row) ? getId(row) : undefined);
  return (
    <AttendanceDays
      lessonLimit={lessonLimit}
      records={items}
      selected={selected}
      selectable={selectable}
      onChange={onChange}
      disabled={disabled}
    >
      {(rows) => (
        <ul className="excuse-hour-list" data-selection-enabled={!!onChange || undefined}>
          {rows.map((row) => {
            const id = getId(row);
            const checked = selected.includes(id);
            const title = (
              <span className="attendance-lesson-title">
                <strong>{row.subject_name}</strong>
                {row.starts_at && (
                  <ValueText>
                    {timeLabel(row.starts_at)}
                    {row.ends_at && `–${timeLabel(row.ends_at)}`}
                  </ValueText>
                )}
              </span>
            );
            return (
              <li key={id} className="excuse-hour-row" data-selected={checked || undefined}>
                {onChange && canSelect(row) ? (
                  <Checkbox
                    label={title}
                    aria-label={t("copy.selectExcuseHour", {
                      subject: row.subject_name,
                      date: row.starts_at
                        ? dateLabel(row.starts_at, true)
                        : t("copy.dateNotSpecified"),
                    })}
                    checked={checked}
                    disabled={disabled || (!checked && selected.length >= lessonLimit)}
                    onChange={(event) =>
                      onChange(
                        event.target.checked
                          ? [...selected, id]
                          : selected.filter((item) => item !== id),
                      )
                    }
                  />
                ) : (
                  <div className="attendance-lesson-caption">{title}</div>
                )}
                <div className="excuse-hour-content">{children(row)}</div>
              </li>
            );
          })}
        </ul>
      )}
    </AttendanceDays>
  );
}

// pro delku absence, pocet hodin zobraz pres AttendanceHours.
export function AttendanceDuration({
  late,
  missed,
}: {
  late?: number | null;
  missed?: number | null;
}) {
  const { t } = useTranslation("classbook");
  return (
    <>
      {late != null && <ValueText>{t("excuses.lateMinutes", { count: late })}</ValueText>}
      {missed != null && <ValueText>{t("excuses.missedMinutes", { count: missed })}</ValueText>}
    </>
  );
}
