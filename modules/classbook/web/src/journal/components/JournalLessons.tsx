import type { useLessonJournal } from "../hooks/useLessonJournal";

import { Badge, ChoiceGroup, Select, useTranslation, ValueText } from "@bod/core";

import { journalIdentity } from "../journal";

export function JournalLessons({ model }: { model: ReturnType<typeof useLessonJournal> }) {
  const { t } = useTranslation("classbook");
  const { chosen, visiblePages: pages, names, time, navigate, setSelected, schoolScope } = model;
  if (!chosen) return null;
  const select = (key: string) => {
    const page = pages.find((row) => row.key === key);
    if (page) navigate(() => setSelected(journalIdentity(page)));
  };
  return (
    <LessonPicker
      value={chosen.key}
      onChange={select}
      lessons={pages.map((page) => {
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
          key: page.key,
          subject,
          group,
          period,
          status,
          teacher: schoolScope ? teacher : "",
          signed: page.entry?.status === "signed",
        };
      })}
    />
  );
}

type LessonOption = {
  key: string;
  subject: string;
  group: string;
  teacher: string;
  period: string;
  status: string;
  signed: boolean;
};

export function LessonPicker({
  lessons,
  value,
  onChange,
}: {
  lessons: LessonOption[];
  value: string;
  onChange: (key: string) => void;
}) {
  const { t } = useTranslation("classbook");
  const options = lessons.map(({ key, subject, group, period, status, teacher, signed }) => ({
    value: key,
    compact: [period.split("–")[0], subject, group, teacher].filter(Boolean).join(", "),
    label: [t("journal.lessonOption", { period, subject, group, status }), teacher]
      .filter(Boolean)
      .join(", "),
    content: (
      <span className="journal-lesson-label">
        <span className="journal-lesson-metadata">
          <ValueText>{period}</ValueText>
          <Badge kind="status" tone={signed ? "success" : "neutral"}>
            {status}
          </Badge>
        </span>
        <span className="journal-lesson-title">{[subject, group].filter(Boolean).join(", ")}</span>
        {teacher && <ValueText kind="person">{teacher}</ValueText>}
      </span>
    ),
  }));
  return (
    <>
      <div className="journal-desktop">
        <ChoiceGroup
          variant="filter"
          label={t("copy.lessonsOnTheSelectedDay")}
          layout="list"
          value={value}
          options={options}
          onChange={onChange}
        />
      </div>
      {lessons.length > 1 && (
        <div className="journal-mobile ui-pane-filters">
          <Select
            aria-label={t("copy.lessonsOnTheSelectedDay")}
            searchable
            value={value}
            onValueChange={onChange}
          >
            {options.map((option) => (
              <option key={option.value} value={option.value}>
                {option.compact}
              </option>
            ))}
          </Select>
        </div>
      )}
    </>
  );
}
