import type { SourceContext } from "@bod/api-client";

import { dateLabel, useTranslation, ValueGroup, ValueText } from "@bod/core";

// pro podrobnosti zdroje zpravy, nezobrazuj skryta pole.
export function SourceDetails({
  title,
  context,
}: {
  title: string;
  context?: SourceContext | null;
}) {
  const { t } = useTranslation("communication");
  if (!context) return null;
  const details = [
    context.subject_name,
    context.group_name,
    context.student_name,
    context.value && t("references.gradeValue", { value: context.value }),
    context.assessment_title,
    context.weight != null && t("shared.weight", { weight: context.weight }),
    context.included_in_average === false && t("shared.excluded"),
    context.graded_on && dateLabel(context.graded_on),
    context.starts_at && dateLabel(context.starts_at, true),
    context.due_at && t("references.due", { date: dateLabel(context.due_at, true) }),
    context.version_number != null && t("references.version", { number: context.version_number }),
  ].filter((item) => item && item !== title);
  if (!details.length) return null;
  return (
    <small>
      <ValueGroup>
        {[...new Set(details)].map((value) => (
          <ValueText
            key={String(value)}
            kind={
              value === context.subject_name
                ? "subject"
                : value === context.group_name
                  ? "group"
                  : value === context.student_name
                    ? "person"
                    : undefined
            }
          >
            {value}
          </ValueText>
        ))}
      </ValueGroup>
    </small>
  );
}
