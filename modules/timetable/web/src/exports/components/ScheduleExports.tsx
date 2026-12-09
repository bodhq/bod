import type { ScheduleLesson } from "@bod/api-client/types.gen";

import { Button, Dialog, downloadCsv, downloadText, useTranslation } from "@bod/core";
import { useState } from "react";

import { scheduleCalendar } from "../schedule-export";

export function ScheduleExports({
  lessons,
  pending,
  title,
}: {
  lessons: ScheduleLesson[];
  pending: boolean;
  title: string;
}) {
  const { t, i18n } = useTranslation("timetable");
  const [open, setOpen] = useState(false);
  const date = (value: string) =>
    new Intl.DateTimeFormat(i18n.resolvedLanguage, {
      timeZone: "Europe/Prague",
      dateStyle: "medium",
    }).format(new Date(value));
  const time = (value: string) =>
    new Intl.DateTimeFormat(i18n.resolvedLanguage, {
      timeZone: "Europe/Prague",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(value));
  const sorted = [...lessons].sort(
    (a, b) => a.starts_at.localeCompare(b.starts_at) || a.group_name.localeCompare(b.group_name),
  );
  const headings = (["date", "time", "subject", "group", "teacher", "room", "status"] as const).map(
    (key) => t(`export.${key}`),
  );
  const rows = sorted.map((lesson) => [
    date(lesson.starts_at),
    `${time(lesson.starts_at)}–${time(lesson.ends_at)}`,
    lesson.subject_name,
    lesson.group_name,
    lesson.teacher_name,
    lesson.room_code ?? lesson.room_name ?? "",
    t(
      lesson.change_type === "cancelled"
        ? "export.cancelled"
        : lesson.change_type !== null && lesson.change_type !== undefined
          ? "export.modified"
          : "export.scheduled",
    ),
  ]);
  return (
    <>
      <Button
        variant="secondary"
        disabled={pending || !lessons.length}
        onClick={() => {
          setOpen(true);
        }}
      >
        {t("export.open")}
      </Button>
      {open && (
        <Dialog
          open
          title={t("export.title")}
          description={t("export.hint")}
          onClose={() => setOpen(false)}
          showCancel
        >
          <div className="ui-stack">
            <p>{title}</p>
            <div className="page-actions">
              <Button
                variant="secondary"
                onClick={() => downloadCsv("bod-timetable.csv", headings, rows)}
              >
                {t("export.csv")}
              </Button>
              <Button
                variant="secondary"
                onClick={() =>
                  downloadText(
                    "bod-timetable.ics",
                    scheduleCalendar(
                      sorted,
                      (lesson) =>
                        `${t("export.group")}: ${lesson.group_name}\n${t("export.teacher")}: ${lesson.teacher_name}`,
                    ),
                    "text/calendar;charset=utf-8",
                  )
                }
              >
                {t("export.calendar")}
              </Button>
            </div>
          </div>
        </Dialog>
      )}
    </>
  );
}
