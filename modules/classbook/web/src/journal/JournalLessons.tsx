import type { useLessonJournal } from "./useLessonJournal";

import {
  ChoiceGroup,
  Panel,
  PanelHeader,
  Select,
  useTranslation,
  ValueGroup,
  ValueText,
} from "@bod/core";

import { journalIdentity } from "./journal";

export function JournalLessons({
  model,
  compact = false,
}: {
  model: ReturnType<typeof useLessonJournal>;
  compact?: boolean;
}) {
  const { t } = useTranslation("classbook");
  const { chosen, pages, names, time, navigate, setSelected, schoolScope } = model;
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
      label: t("journal.lessonOption", { period, subject, group, status }),
      content: (
        <span className="journal-lesson-label">
          <span className="journal-lesson-metadata">
            <ValueText>{period}</ValueText>
            <ValueText tone={page.entry?.status === "signed" ? "success" : "neutral"}>
              {status}
            </ValueText>
          </span>
          <span className="journal-lesson-title">{subject}</span>
          <ValueGroup>
            <ValueText>{group}</ValueText>
            {schoolScope && teacher && <ValueText>{teacher}</ValueText>}
          </ValueGroup>
        </span>
      ),
    };
  });
  const select = (key: string) => {
    const page = pages.find((row) => row.key === key);
    if (page) navigate(() => setSelected(journalIdentity(page)));
  };
  if (compact)
    return (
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
    );
  return (
    <Panel className="ui-stack journal-lessons">
      <PanelHeader
        title={t("journal.lessons")}
        description={t("journal.lessonCount", { count: pages.length })}
      />
      <ChoiceGroup
        label={t("copy.lessonsOnTheSelectedDay")}
        layout="list"
        value={chosen.key}
        options={options}
        onChange={select}
      />
    </Panel>
  );
}
