import type { EventRead } from "@bod/api-client";

import {
  Button,
  ChoiceGroup,
  DatePicker,
  ErrorState,
  LoadingState,
  schoolDay,
  useReferenceNames,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { currentEventQuery } from "../api";
import { compareEvent, type Decisions, type EventDraft, type Field } from "../event-draft";

type Props = {
  original: EventRead;
  draft: EventDraft;
  onApply: (event: EventRead, merged: EventDraft) => void;
};
export function EventConflict(props: Props) {
  const { t } = useTranslation("calendar");
  const [day, setDay] = useState(() => schoolDay(props.original.starts_at));
  const current = useQuery(currentEventQuery(props.original, day));
  return (
    <div className="ui-stack">
      <p role="alert">{t("events.conflict")}</p>
      {!day || (current.isSuccess && !current.data) ? (
        <>
          <p>{t("events.missing")}</p>
          <DatePicker label={t("events.searchDay")} value={day} onChange={setDay} />
        </>
      ) : current.isPending || current.fetchStatus !== "idle" ? (
        <LoadingState layout="inline" />
      ) : current.error ? (
        <ErrorState error={current.error} onRetry={() => current.refetch()} />
      ) : (
        current.data && <Comparison key={current.data.revision} {...props} current={current.data} />
      )}
    </div>
  );
}
function Comparison({ original, current, draft, onApply }: Props & { current: EventRead }) {
  const { t } = useTranslation("calendar");
  const [choices, setChoices] = useState<Decisions>({});
  const names = useReferenceNames(["teaching_groups"]).teaching_groups;
  const { differences, merged, latest } = compareEvent(original, draft, current, choices);
  const labels = {
    title: t("name"),
    description: t("descriptionLabel"),
    location: t("location"),
    target_group_ids: t("group"),
    period: t("eventDays"),
    status: t("events.status"),
  };
  function describe(row: EventDraft, field: Field) {
    if (field === "period")
      return [
        row.all_day ? t("events.wholeDay") : "",
        row.starts_at.replace("T", " "),
        "–",
        row.ends_at.replace("T", " "),
      ]
        .filter(Boolean)
        .join(" ");
    if (field === "status") return t(row.status === "draft" ? "events.draftStatus" : row.status);
    if (field === "target_group_ids")
      return row.target_group_ids
        .map(
          (id) =>
            current.target_groups?.find((group) => group.id === id)?.name ??
            original.target_groups?.find((group) => group.id === id)?.name ??
            names?.[id] ??
            t("events.unknownGroup"),
        )
        .join(", ");
    return row[field] || t("events.empty");
  }
  return (
    <>
      {differences.map(({ field, selected }) => (
        <ChoiceGroup
          key={field}
          label={labels[field]}
          showLabel
          layout="cards"
          value={selected ?? ""}
          options={[
            { value: "local", label: t("events.local"), description: describe(draft, field) },
            { value: "current", label: t("events.current"), description: describe(latest, field) },
          ]}
          onChange={(value) => {
            if (value) setChoices({ ...choices, [field]: value });
          }}
        />
      ))}
      <Button
        variant="secondary"
        disabled={differences.some((item) => !item.selected)}
        onClick={() => onApply(current, merged)}
      >
        {t("events.compare")}
      </Button>
    </>
  );
}
