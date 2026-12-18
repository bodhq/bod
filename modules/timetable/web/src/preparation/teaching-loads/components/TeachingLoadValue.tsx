import type { Row } from "@bod/core";

import { Button, Input, Quantity, SaveStatus, useTranslation, ValueText } from "@bod/core";
import { Save } from "lucide-react";
import { useId } from "react";

import { useTeachingLoadValue } from "../hooks/useTeachingLoadValue";

export function TeachingLoadValue({
  assignment,
  label,
  showWeek,
  week,
  current,
  readOnly,
}: {
  assignment: Row;
  label: string;
  showWeek: boolean;
  week: Row;
  current?: Row;
  readOnly: boolean;
}) {
  const { t } = useTranslation("timetable");
  const feedbackId = useId();
  const { value, setValue, dirty, save } = useTeachingLoadValue({ assignment, week, current });
  return (
    <form
      className="ui-stack gap-1"
      onSubmit={(event) => {
        event.preventDefault();
        if (!readOnly && dirty && !save.isPending) save.mutate();
      }}
    >
      {showWeek && <ValueText>{t("loads.week", { code: String(week.code) })}</ValueText>}
      {!current && <ValueText tone="warning">{t("loads.missing")}</ValueText>}
      {current && Number(current.periods) === 0 && (
        <ValueText>{t("commands.noTeaching")}</ValueText>
      )}
      {readOnly ? (
        current ? (
          <Quantity value={Number(current.periods)} label={t("loads.hours")} />
        ) : null
      ) : (
        <div className="flex items-center gap-2">
          <Input
            type="number"
            min={0}
            step={1}
            fieldWidth="short"
            aria-label={t("loads.hoursLabel", { assignment: label, week: String(week.code) })}
            aria-describedby={feedbackId}
            value={value}
            disabled={save.isPending}
            onChange={(event) => setValue(event.target.value)}
          />
          <Button
            type="submit"
            variant="secondary"
            size="icon"
            aria-label={t("loads.save")}
            title={t("loads.save")}
            disabled={!dirty}
            className={dirty || save.isPending ? undefined : "invisible"}
            isLoading={save.isPending}
          >
            <Save aria-hidden="true" />
          </Button>
        </div>
      )}
      {!readOnly && (
        <SaveStatus
          id={feedbackId}
          pending={save.isPending}
          dirty={dirty}
          saved={save.isSuccess}
          error={save.error}
        />
      )}
    </form>
  );
}
