import type { Row } from "@bod/core";
import type { useTeachingLoadDrafts } from "../hooks/useTeachingLoadDrafts";

import { Badge, Input, NavigationButton, useTranslation, ValueText } from "@bod/core";
import { Undo2 } from "lucide-react";
import { useId } from "react";

import { useTeachingLoadValue } from "../hooks/useTeachingLoadValue";
import "./load-value.css";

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
  const weekLabel = showWeek && (
    <ValueText>{t("loads.week", { code: String(week.code) })}</ValueText>
  );
  if (readOnly)
    return (
      <div className="load-quantity">
        {weekLabel}
        {!current ? (
          <Badge kind="status" tone="warning" variant="plain">
            {t("loads.missing")}
          </Badge>
        ) : Number(current.periods) === 0 ? (
          <ValueText>{t("loads.none")}</ValueText>
        ) : (
          <strong>{t("loads.periods", { count: Number(current.periods) })}</strong>
        )}
      </div>
    );
  return (
    <form
      className="ui-stack"
      data-spacing="label"
      onSubmit={(event) => {
        event.preventDefault();
        if (dirty) review();
      }}
    >
      {weekLabel}
      <div className="load-edit">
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
          <NavigationButton
            aria-label={t("loads.revert")}
            title={t("loads.revert")}
            onClick={() => setValue(stored)}
          >
            <Undo2 size={16} aria-hidden="true" />
          </NavigationButton>
        )}
      </div>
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
