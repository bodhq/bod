import type { PermanentScope, PermanentSheet } from "../permanent-export";

import { useTranslation } from "@bod/core";

import { teacherSurname } from "../../grid/names";

export function PermanentTimetableSheet({
  sheet,
  scope,
  name,
  plan,
  version,
  status,
  validity,
  note,
}: {
  sheet: PermanentSheet;
  scope: PermanentScope;
  name: string;
  plan?: string;
  version: string;
  status: string;
  validity: string;
  note?: string;
}) {
  const { t, i18n } = useTranslation("timetable");
  const week = sheet.weeks.length === 1 ? (sheet.weeks[0]?.code ?? "") : t("permanent.allWeeks");
  const dayName = (day: number) =>
    new Intl.DateTimeFormat(i18n.resolvedLanguage, { weekday: "short", timeZone: "UTC" }).format(
      new Date(Date.UTC(2024, 0, day)),
    );
  return (
    <article className="permanent-sheet" aria-label={t("permanent.pageLabel", { name, week })}>
      <header className="permanent-sheet-heading">
        <div>
          <p className="permanent-sheet-eyebrow">{t("permanent.title")}</p>
          <h1>{name}</h1>
          <p>
            {t(`permanent.${scope}`)}
            {plan && (
              <>
                <span aria-hidden="true"> / </span>
                {plan}
              </>
            )}
          </p>
        </div>
        <div className="permanent-sheet-context">
          <img src="/brand/logo-black.svg" alt="" width="270" height="160" />
          <strong>{sheet.weeks.length === 1 ? t("loads.week", { code: week }) : week}</strong>
          <span>{status}</span>
        </div>
      </header>
      <div className="permanent-sheet-table">
        <table>
          <caption>{t("permanent.pageLabel", { name, week })}</caption>
          <colgroup>
            <col className="permanent-sheet-day-column" />
            {sheet.slots.map((slot) => (
              <col key={slot.id} />
            ))}
          </colgroup>
          <thead>
            <tr>
              <th scope="col">{t("copy.day")}</th>
              {sheet.slots.map((slot) => (
                <th key={slot.id} scope="col">
                  <strong>{slot.position}.</strong>
                  <span>
                    {slot.start_time.slice(0, 5)}–{slot.end_time.slice(0, 5)}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sheet.days.map((day) => (
              <tr key={day.position}>
                <th scope="row">{dayName(day.position)}</th>
                {day.cells.map((lessons, index) => (
                  <td key={sheet.slots[index]?.id}>
                    <div
                      className="permanent-sheet-cell"
                      data-divided={lessons.length > 1 || undefined}
                    >
                      {lessons.map((lesson) => (
                        <div className="permanent-sheet-lesson" key={lesson.id}>
                          {lesson.weekCodes.length > 0 && (
                            <span className="permanent-sheet-week">
                              {t("permanent.weekOnly", { weeks: lesson.weekCodes.join(", ") })}
                            </span>
                          )}
                          <strong title={lesson.subject}>{lesson.code || lesson.subject}</strong>
                          {(scope === "group" || scope === "student") && lesson.group !== name && (
                            <span>{lesson.group}</span>
                          )}
                          <div className="permanent-sheet-lesson-context">
                            <span>
                              {scope === "group" || scope === "student"
                                ? teacherSurname(lesson.teacher)
                                : lesson.group}
                            </span>
                            {scope !== "room" && <span>{lesson.room ?? t("studio.noRoom")}</span>}
                          </div>
                          {scope === "room" && <span>{teacherSurname(lesson.teacher)}</span>}
                        </div>
                      ))}
                    </div>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <footer className="permanent-sheet-footer">
        {sheet.weeks.length > 1 && <p>{t("permanent.unmarkedLessons")}</p>}
        {note && <p>{note}</p>}
        <dl className="permanent-sheet-legend">
          {sheet.subjects.map((subject) => (
            <div key={subject.id}>
              <dt>{subject.code}</dt>
              <dd>{subject.name}</dd>
            </div>
          ))}
        </dl>
        {scope !== "teacher" && sheet.teachers.length > 0 && (
          <p>{sheet.teachers.map((teacher) => teacher.name).join(", ")}</p>
        )}
        <div className="permanent-sheet-validity">
          <span>{validity}</span>
          <span>{version}</span>
        </div>
      </footer>
    </article>
  );
}
