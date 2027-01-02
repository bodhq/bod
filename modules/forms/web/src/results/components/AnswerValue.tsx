import type { FormField } from "@bod/api-client";

import { dateLabel, formatLocale, StoredAttachments, TextContent, useTranslation } from "@bod/core";

import { blank } from "../../responses/answers";

// pro zobrazeni odpovedi, pro zadani pouzij AnswerInput.
export function AnswerValue({ field, value }: { field: FormField; value: unknown }) {
  const { t, i18n } = useTranslation("forms");
  if (blank(value)) return t("notAnswered");
  if (field.type === "file")
    return Array.isArray(value) && value.every((file) => typeof file === "string") ? (
      <StoredAttachments label={field.label} ids={value} />
    ) : (
      t("notAnswered")
    );
  if (field.type === "rating" && typeof value === "number")
    return t("answer.score", { score: value, label: field.rating_labels?.[value - 1] ?? "" });
  if (typeof value === "number")
    return value.toLocaleString(formatLocale(i18n.language), { maximumSignificantDigits: 17 });
  if (field.type === "date" && typeof value === "string") return dateLabel(value);
  if (typeof value === "boolean") return t(value ? "yes" : "no");
  if (Array.isArray(value)) return value.join(", ");
  return <TextContent>{String(value)}</TextContent>;
}
