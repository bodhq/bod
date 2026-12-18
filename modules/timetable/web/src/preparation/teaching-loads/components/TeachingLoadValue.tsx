import type { Row } from "@bod/core";

import { Button, Input, Quantity, SaveStatus, useTranslation, ValueText } from "@bod/core";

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
  const { value, setValue, dirty, save } = useTeachingLoadValue({ assignment, week, current });
  return (
    <form
      className="ui-stack gap-1"
      onSubmit={(event) => {
        event.preventDefault();
        if (!readOnly && !save.isPending) save.mutate();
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
        <Input
          type="number"
          min={0}
          step={1}
          fieldWidth="short"
          aria-label={t("loads.hoursLabel", { assignment: label, week: String(week.code) })}
          value={value}
          disabled={save.isPending}
          onChange={(event) => setValue(event.target.value)}
        />
      )}
      {!readOnly && dirty && (
        <Button type="submit" variant="secondary" size="sm" isLoading={save.isPending}>
          {t("loads.save")}
        </Button>
      )}
      {save.isError && (
        <p role="alert" className="text-sm text-(--color-destructive)">
          {save.error.message}
        </p>
      )}
      <SaveStatus
        pending={save.isPending}
        dirty={dirty}
        saved={save.isSuccess}
        error={save.isError}
      />
    </form>
  );
}
