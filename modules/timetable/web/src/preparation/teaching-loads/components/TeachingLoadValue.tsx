import type { Row } from "@bod/core";
import type { useTeachingLoadDrafts } from "../hooks/useTeachingLoadDrafts";

import { Button, Input, Quantity, useTranslation, ValueText } from "@bod/core";
import { Save, Undo2 } from "lucide-react";
import { useId } from "react";

import { useTeachingLoadValue } from "../hooks/useTeachingLoadValue";

export function TeachingLoadValue({
  assignment,
  label,
  showWeek,
  week,
  current,
  readOnly,
  drafts,
  review,
}: {
  assignment: Row;
  label: string;
  showWeek: boolean;
  week: Row;
  current?: Row;
  readOnly: boolean;
  drafts: ReturnType<typeof useTeachingLoadDrafts>;
  review: () => void;
}) {
  const { t } = useTranslation("timetable");
  const feedbackId = useId();
  const { value, setValue, dirty, stored, original } = useTeachingLoadValue({
    assignment,
    week,
    current,
    drafts,
  });
  return (
    <form
      className="ui-stack"
      data-spacing="label"
      onSubmit={(event) => {
        event.preventDefault();
        if (!readOnly && dirty) review();
      }}
    >
      {showWeek && <ValueText>{t("loads.week", { code: String(week.code) })}</ValueText>}
      {readOnly && !current && <ValueText tone="warning">{t("loads.missing")}</ValueText>}
      {readOnly && current && Number(current.periods) === 0 && (
        <ValueText>{t("commands.noTeaching")}</ValueText>
      )}
      {readOnly ? (
        current ? (
          <Quantity value={Number(current.periods)} label={t("loads.hours")} />
        ) : null
      ) : (
        <div className="page-actions">
          <Input
            type="number"
            placeholder={t("loads.missing")}
            aria-description={t("commands.loadHint")}
            min={0}
            step={1}
            fieldWidth="short"
            aria-label={t("loads.hoursLabel", { assignment: label, week: String(week.code) })}
            aria-describedby={dirty && original !== stored ? feedbackId : undefined}
            value={value}
            onChange={(event) => setValue(event.target.value)}
          />
          {dirty && (
            <>
              <Button
                type="submit"
                variant="secondary"
                size="icon"
                aria-label={t("workload.preview")}
                title={t("workload.preview")}
              >
                <Save aria-hidden="true" />
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="icon"
                aria-label={t("loads.revert")}
                title={t("loads.revert")}
                onClick={() => setValue(stored)}
              >
                <Undo2 aria-hidden="true" />
              </Button>
            </>
          )}
        </div>
      )}
      {dirty && original !== stored && (
        <p id={feedbackId} role="status">
          {t("loads.changed", {
            before: original || t("workload.empty"),
            current: stored || t("workload.empty"),
          })}
        </p>
      )}
    </form>
  );
}
