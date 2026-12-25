import type { ScheduleLesson } from "@bod/api-client";

import {
  EmptyState,
  ErrorState,
  LoadingState,
  RecordPicker,
  Select,
  today,
  useExtension,
  usePermissions,
  useReferenceNames,
  useTranslation,
} from "@bod/core";
import { useTeachingChoices } from "@bod/school";
import { useState } from "react";

export function useTeachingTarget(initial?: { group_id: string; subject_id: string }) {
  const can = usePermissions();
  const manage = can("school.manage");
  const { t } = useTranslation("assignments");
  const choices = useTeachingChoices(today(), !manage);
  const names = useReferenceNames(manage ? ["teaching_groups", "subjects"] : []);
  const [lesson, setLesson] = useState<ScheduleLesson | null>(null);
  const [ids, setIds] = useState({
    group_id: initial?.group_id ?? "",
    subject_id: initial?.subject_id ?? "",
  });
  const match =
    lesson ??
    choices.data?.find((row) => row.group_id === ids.group_id && row.subject_id === ids.subject_id);
  const details = [
    {
      key: "group",
      label: t("group"),
      value: match?.group_name || names.teaching_groups?.[ids.group_id] || t("unknownGroup"),
    },
    {
      key: "subject",
      label: t("subject"),
      value: match?.subject_name || names.subjects?.[ids.subject_id] || t("unknownSubject"),
    },
  ];
  return {
    ids,
    setIds,
    lesson,
    setLesson,
    manage,
    choices,
    details,
    complete: !!ids.group_id && !!ids.subject_id,
  };
}

// pro vyber cilove vyuky, respektuj aktivni skolni rok.
export function TeachingTargetPicker({ target }: { target: ReturnType<typeof useTeachingTarget> }) {
  const { t } = useTranslation("assignments");
  const can = usePermissions();
  const LessonChoice = useExtension("records.lesson-choice");
  const { ids, setIds, choices, manage } = target;
  if (manage)
    return (
      <div className="ui-form-grid" data-layout="filters">
        <RecordPicker
          resource="teaching_groups"
          label={t("group")}
          value={[ids.group_id]}
          onChange={(values) => setIds({ ...ids, group_id: values[0] ?? "" })}
        />
        <RecordPicker
          resource="subjects"
          label={t("subject")}
          value={[ids.subject_id]}
          onChange={(values) => setIds({ ...ids, subject_id: values[0] ?? "" })}
        />
      </div>
    );
  if (choices.allowed && choices.isPending) return <LoadingState layout="inline" />;
  if (choices.error) return <ErrorState error={choices.error} onRetry={() => choices.refetch()} />;
  if (choices.allowed && choices.data?.length)
    return (
      <Select
        searchable
        label={t("author.teaching")}
        value={target.complete ? `${ids.group_id}:${ids.subject_id}` : ""}
        onValueChange={(key) => {
          const match = choices.data.find((row) => `${row.group_id}:${row.subject_id}` === key);
          target.setLesson(null);
          setIds({ group_id: match?.group_id ?? "", subject_id: match?.subject_id ?? "" });
        }}
      >
        <option value="">{t("author.chooseTeaching")}</option>
        {choices.data.map((row) => {
          const key = `${row.group_id}:${row.subject_id}`;
          return (
            <option
              data-short-label={row.group_name}
              data-category={row.subject_name}
              key={key}
              value={key}
            >
              {row.group_name}
              {", "}
              {row.subject_name}
            </option>
          );
        })}
      </Select>
    );
  if (!choices.allowed && LessonChoice && can("timetable.read"))
    return (
      <LessonChoice
        value={target.lesson}
        onChange={(row) => {
          target.setLesson(row);
          setIds({ group_id: row?.group_id ?? "", subject_id: row?.subject_id ?? "" });
        }}
      />
    );
  return <EmptyState title={t("author.noTeachingChoices")} />;
}
