import type { useLessonJournal } from "../hooks/useLessonJournal";

import { ChoiceGroup, Select, useTranslation, ValueText } from "@bod/core";

import { journalIdentity } from "../journal";

export function JournalLessons({ model }: { model: ReturnType<typeof useLessonJournal> }) {
  const { t } = useTranslation("classbook");
  const { chosen, visiblePages: pages, names, time, navigate, setSelected, schoolScope } = model;
  if (!chosen) return null;
  const options = pages.map((page) => {
    const group =
      names.teaching_groups?.[page.entry?.group_id ?? page.lesson?.group_id ?? ""] ?? "";
    const subject =
      names.subjects?.[page.entry?.subject_id ?? page.lesson?.subject_id ?? ""] ??
      t("copy.scheduledTeaching");
    const teacher =
      names.users?.[page.entry?.actual_teacher_id ?? page.lesson?.teacher_id ?? ""] ?? "";
    const status = t(
      page.entry?.status === "signed"
        ? "copy.signed2"
        : page.entry
          ? "copy.draft"
          : "copy.toRecord",
    );
    const period = `${time(page.starts)}–${time(page.entry?.ends_at ?? page.lesson?.ends_at ?? page.starts)}`;
    return {
      value: page.key,
      label: [t("journal.lessonOption", { period, subject, group, status }), schoolScope && teacher]
        .filter(Boolean)
        .join(", "),
      content: (
        <span className="journal-lesson-label">
          <span className="journal-lesson-metadata">
            <ValueText>{period}</ValueText>
            <ValueText emphasis tone={page.entry?.status === "signed" ? "success" : "neutral"}>
              {status}
            </ValueText>
          </span>
          <span className="journal-lesson-title">
            {[subject, group].filter(Boolean).join(", ")}
          </span>
          {schoolScope && teacher && <ValueText>{teacher}</ValueText>}
        </span>
      ),
    };
  });
  const select = (key: string) => {
    const page = pages.find((row) => row.key === key);
    if (page) navigate(() => setSelected(journalIdentity(page)));
  };
  return (
    <>
      <div className="journal-desktop">
        <ChoiceGroup
          variant="filter"
          label={t("copy.lessonsOnTheSelectedDay")}
          layout="list"
          value={chosen.key}
          options={options}
          onChange={select}
        />
      </div>
      {pages.length > 1 && (
        <div className="journal-mobile">
          <Select
            label={t("copy.lessonsOnTheSelectedDay")}
            searchable
            value={chosen.key}
            onValueChange={select}
          >
            {options.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        </div>
      )}
    </>
  );
}
