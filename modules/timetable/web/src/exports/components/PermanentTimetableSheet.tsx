import type { RefObject } from "react";
import type { PermanentScope, PermanentSheet } from "../permanent-export";

import { addDays, dateLabel, NavigationButton, useTranslation } from "@bod/core";
import { ZoomIn, ZoomOut } from "lucide-react";
import { useLayoutEffect, useState } from "react";

import { classGroupLabel, teacherSurname } from "../../grid/names";
import "../permanent-print.css";
import { fitPermanentSheet } from "../print-permanent";

export function PermanentTimetableSheet({
  content,
  sheet,
  scope,
  name,
  className,
  plan,
  version,
  status,
  validFrom,
  validTo,
  note,
}: {
  content: RefObject<HTMLDivElement | null>;
  sheet: PermanentSheet;
  scope: PermanentScope;
  name: string;
  className?: string;
  plan?: string;
  version?: string;
  status?: string;
  validFrom?: string | null;
  validTo?: string | null;
  note?: string;
}) {
  const { t, i18n } = useTranslation("timetable");
  const from = validFrom && dateLabel(validFrom);
  const to = validTo && dateLabel(addDays(validTo, -1));
  const validity =
    from && to
      ? t("permanent.validity", { from, to })
      : from
        ? t("permanent.validFrom", { from })
        : to
          ? t("permanent.validTo", { to })
          : t("permanent.validityUnset");
  const week = sheet.weeks.length === 1 ? (sheet.weeks[0]?.code ?? "") : t("permanent.allWeeks");
  const groupName = (group: string) =>
    classGroupLabel(group, className ?? (scope === "group" ? name : undefined)) ?? group;
  const dayName = (day: number) =>
    new Intl.DateTimeFormat(i18n.resolvedLanguage, { weekday: "short", timeZone: "UTC" }).format(
      new Date(Date.UTC(2024, 0, day)),
    );
  const surnames = new Set<string>();
  const ambiguous = new Set<string>();
  for (const teacher of sheet.teachers) {
    const surname = teacherSurname(teacher.name);
    if (surnames.has(surname)) ambiguous.add(surname);
    surnames.add(surname);
  }
  const teacherName = (name: string) => {
    const surname = teacherSurname(name);
    return ambiguous.has(surname) ? name : surname;
  };
  const [zoomed, setZoomed] = useState(false);
  useLayoutEffect(() => {
    if (content.current) fitPermanentSheet(content.current);
  });
  useLayoutEffect(() => {
    const pages = content.current;
    const preview = pages?.parentElement;
    if (!pages || !preview) return;
    // rozmery papiru zustavaji stejne i pri zvetseni nebo posouvani nahledu
    const measure = () => {
      if (!pages.offsetWidth || !pages.offsetHeight) return;
      const scale = Math.min(
        1,
        preview.clientWidth / pages.offsetWidth,
        preview.clientHeight / pages.offsetHeight,
      );
      preview.style.setProperty("--preview-fit", String(scale));
    };
    const fit = () => fitPermanentSheet(pages);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(preview);
    document.fonts.addEventListener("loadingdone", fit);
    return () => {
      observer.disconnect();
      document.fonts.removeEventListener("loadingdone", fit);
    };
  }, [content]);
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm">{t("permanent.format")}</p>
        <NavigationButton
          aria-label={t(zoomed ? "permanent.fit" : "permanent.zoom")}
          size="default"
          onClick={() => setZoomed((value) => !value)}
        >
          {zoomed ? <ZoomOut size={17} /> : <ZoomIn size={17} />}
          {t(zoomed ? "permanent.fit" : "permanent.zoom")}
        </NavigationButton>
      </div>
      <section
        className="permanent-print-preview"
        data-zoomed={zoomed || undefined}
        aria-label={t("permanent.preview")}
        // biome-ignore lint/a11y/noNoninteractiveTabindex: posouvatelny tiskovy nahled musi byt pristupny klavesnici
        tabIndex={0}
      >
        <div className="permanent-print-pages" ref={content}>
          <article
            className="permanent-sheet"
            data-wide={sheet.slots.length > 10 || undefined}
            aria-label={t("permanent.pageLabel", { name, week })}
          >
            <header className="permanent-sheet-heading">
              <div>
                <p>{t("permanent.heading")}</p>
                <h1>{name}</h1>
              </div>
              <div className="permanent-sheet-context">
                <strong>{sheet.weeks.length === 1 ? t("loads.week", { code: week }) : week}</strong>
                <span>{validity}</span>
              </div>
              <img src="/brand/logo-black.svg" alt="" width="270" height="160" />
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
                      {day.cells.every((cell) => !cell.length) ? (
                        <td colSpan={sheet.slots.length} className="permanent-sheet-free">
                          {t("copy.noTeaching")}
                        </td>
                      ) : (
                        day.cells.map((lessons, index) => {
                          const first = lessons[0];
                          const shared =
                            first &&
                            lessons.length > 1 &&
                            lessons.every(
                              (item) =>
                                item.subjectId === first.subjectId && !item.weekCodes.length,
                            );
                          return (
                            <td
                              key={sheet.slots[index]?.id}
                              data-empty={!lessons.length || undefined}
                            >
                              {shared && (
                                <strong className="permanent-sheet-subject">
                                  {first.code || first.subject}
                                </strong>
                              )}
                              <div
                                className="permanent-sheet-cell"
                                data-divided={lessons.length > 1 || undefined}
                              >
                                {lessons.map((lesson) => (
                                  <div key={lesson.id} className="permanent-sheet-lesson">
                                    {!!lesson.weekCodes.length && (
                                      <span className="permanent-sheet-week">
                                        {t("permanent.weekOnly", {
                                          weeks: lesson.weekCodes.join(", "),
                                        })}
                                      </span>
                                    )}
                                    {!shared && (
                                      <strong className="permanent-sheet-subject">
                                        {lesson.code || lesson.subject}
                                      </strong>
                                    )}
                                    <div className="permanent-sheet-people">
                                      {groupName(lesson.group) && <b>{groupName(lesson.group)}</b>}
                                      {scope !== "teacher" && (
                                        <span>{teacherName(lesson.teacher)}</span>
                                      )}
                                    </div>
                                    {scope !== "room" && (
                                      <span className="permanent-sheet-room">
                                        {lesson.room ?? t("studio.noRoom")}
                                      </span>
                                    )}
                                  </div>
                                ))}
                              </div>
                            </td>
                          );
                        })
                      )}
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
              {version && (
                <div className="permanent-sheet-validity">
                  <span>
                    {[t(`permanent.${scope}`), plan, version].filter(Boolean).join(" / ")}
                  </span>
                  <span>{status}</span>
                </div>
              )}
            </footer>
          </article>
        </div>
      </section>
    </>
  );
}
