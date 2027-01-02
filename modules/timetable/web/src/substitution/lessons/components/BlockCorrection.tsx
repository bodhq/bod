import type { ScheduleLesson } from "@bod/api-client/types.gen";

import { Button, DateText, Stack, SupportingText, timeLabel, useTranslation } from "@bod/core";

import { lessonChangeLimit } from "../../api";
import { substitutionLessonKey } from "../model";

export function BlockCorrection({
  missing,
  consecutive,
  selectedCount,
  disabled,
  onAdd,
}: {
  missing: ScheduleLesson[];
  consecutive: boolean;
  selectedCount: number;
  disabled: boolean;
  onAdd: () => void;
}) {
  const { t } = useTranslation("timetable");
  return (
    <Stack spacing="compact">
      {!consecutive && <SupportingText>{t("substitute.blockHint")}</SupportingText>}
      {missing.length > 0 && (
        <>
          <strong>{t("substitute.outsideSelection")}</strong>
          <ul>
            {missing.map((lesson) => (
              <li key={substitutionLessonKey(lesson)}>
                {t("analysis.source", {
                  subject: lesson.subject_name,
                  group: lesson.group_name,
                })}
                {", "}
                <DateText value={lesson.starts_at} />
                {", "}
                {timeLabel(lesson.starts_at)}–{timeLabel(lesson.ends_at)}
                {", "}
                {lesson.teacher_name}
              </li>
            ))}
          </ul>
          {!missing.some((lesson) => lesson.change_type) &&
            selectedCount + missing.length <= lessonChangeLimit && (
              <div className="page-actions">
                <Button variant="secondary" disabled={disabled} onClick={onAdd}>
                  {t("substitute.includeBlock", { count: missing.length })}
                </Button>
              </div>
            )}
        </>
      )}
    </Stack>
  );
}
