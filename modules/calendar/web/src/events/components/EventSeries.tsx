import type { EventRead, SeriesRead } from "@bod/api-client";

import {
  AsyncList,
  addDays,
  Badge,
  Button,
  Checkbox,
  CommandForm,
  DateText,
  DateTimeRangePicker,
  DetailList,
  DetailSection,
  Dialog,
  EmptyState,
  ErrorState,
  FormGrid,
  Input,
  LoadingState,
  LoadMore,
  localInstant,
  Panel,
  PanelHeader,
  queryContent,
  RecordRow,
  requireValue,
  Textarea,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { eventInterval, seriesQuery, useEventSeries } from "../api";
import { useEventActions } from "../hooks/useEvents";

export function EventSeries({ event, editable }: { event: EventRead; editable: boolean }) {
  const { t } = useTranslation("calendar");
  const list = useEventSeries(event.id);
  const [form, setForm] = useState<{ id: string; cancel: boolean } | "new" | null>(null);
  const editor =
    form === "new" ? (
      <SeriesForm event={event} onClose={() => setForm(null)} />
    ) : (
      form && (
        <ExistingSeries
          event={event}
          id={form.id}
          cancel={form.cancel}
          onClose={() => setForm(null)}
        />
      )
    );
  return (
    <Panel>
      {editor}
      <PanelHeader
        title={t("events.series")}
        description={t("events.seriesHint")}
        actions={
          editable &&
          event.status !== "cancelled" && (
            <Button onClick={() => setForm("new")}>{t("events.addSeries")}</Button>
          )
        }
      />
      <AsyncList
        state={queryContent(list)}
        onRetry={() => list.refetch()}
        label={t("events.series")}
        empty={<EmptyState title={t("events.noSeries")} />}
        getKey={(row) => row.id}
        className="ui-plain-list"
      >
        {(item) =>
          item.status === "loading" ? (
            <RecordRow pending />
          ) : (
            <RecordRow
              title={<DateText value={item.data.starts_at} includeTime />}
              actions={
                editable &&
                item.data.status === "active" && (
                  <>
                    <Button
                      variant="secondary"
                      onClick={() => setForm({ id: item.data.id, cancel: false })}
                    >
                      {t("events.editSeries")}
                    </Button>
                    <Button
                      variant="secondary"
                      tone="danger"
                      onClick={() => setForm({ id: item.data.id, cancel: true })}
                    >
                      {t("events.cancelSeries")}
                    </Button>
                  </>
                )
              }
            >
              <DetailList
                layout="columns"
                items={[
                  { key: "count", label: t("events.repeatCount"), value: item.data.repeat_count },
                  {
                    key: "status",
                    label: t("events.status"),
                    value: (
                      <Badge kind="status">
                        {t(item.data.status === "active" ? "active" : "cancelled")}
                      </Badge>
                    ),
                  },
                ]}
              />
            </RecordRow>
          )
        }
      </AsyncList>
      <LoadMore {...list.continuation} />
    </Panel>
  );
}

function ExistingSeries({
  event,
  id,
  cancel,
  onClose,
}: {
  event: EventRead;
  id: string;
  cancel: boolean;
  onClose: () => void;
}) {
  const query = useQuery(seriesQuery(event.id, id));
  if (query.isPending || query.error)
    return (
      <Dialog showCancel open title={event.title} onClose={onClose}>
        {query.error ? (
          <ErrorState error={query.error} onRetry={() => query.refetch()} />
        ) : (
          <LoadingState />
        )}
      </Dialog>
    );
  return <SeriesForm event={event} series={query.data} cancel={cancel} onClose={onClose} />;
}

function SeriesForm({
  event,
  series,
  cancel = false,
  onClose,
}: {
  event: EventRead;
  series?: SeriesRead;
  cancel?: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation("calendar");
  const actions = useEventActions();
  const [values, set] = useState({
    from: series ? localInstant(series.starts_at) : "",
    to: series ? localInstant(series.ends_at) : "",
    count: series?.repeat_count ?? 4,
    excluded: series?.excluded_dates ?? ([] as string[]),
    reason: "",
  });
  const interval = eventInterval(values.from, values.to);
  const dates =
    interval && Number.isInteger(values.count) && values.count > 0 && values.count <= 52
      ? Array.from({ length: values.count }, (_, index) =>
          addDays(values.from.slice(0, 10), index * 7),
        )
      : [];
  const exclusions = values.excluded.filter((day) => dates.includes(day));
  return (
    <CommandForm
      recoverable
      title={t(cancel ? "events.cancelSeries" : series ? "events.editSeries" : "events.addSeries")}
      submitTone={cancel ? "danger" : undefined}
      feedback={cancel ? "cancelled" : "saved"}
      submitLabel={cancel ? t("events.cancelSeries") : undefined}
      values={values}
      onClose={onClose}
      disabled={
        cancel
          ? !values.reason.trim()
          : !interval || !dates.length || (!!series && !values.reason.trim())
      }
      onSubmit={() =>
        cancel
          ? actions.cancelSeries(event.id, requireValue(series).id, {
              expected_revision: requireValue(series).revision,
              reason: values.reason.trim(),
            })
          : series
            ? actions.changeSeries(event.id, series.id, {
                ...requireValue(interval),
                repeat_count: values.count,
                excluded_dates: exclusions,
                expected_revision: series.revision,
                reason: values.reason.trim(),
              })
            : actions.createSeries(event.id, {
                ...requireValue(interval),
                repeat_count: values.count,
                excluded_dates: exclusions,
              })
      }
    >
      <p>{t("events.seriesHint")}</p>
      {!cancel && (
        <>
          <DateTimeRangePicker
            required
            value={{ from: values.from, to: values.to }}
            onChange={({ from, to }) => set({ ...values, from, to })}
          />
          <Input
            required
            type="number"
            min={1}
            max={52}
            label={t("events.repeatCount")}
            value={values.count}
            onChange={(e) => set({ ...values, count: Number(e.target.value) })}
          />
          {dates.length > 0 && (
            <DetailSection title={t("events.exclusions")}>
              <FormGrid>
                {dates.map((day) => (
                  <Checkbox
                    key={day}
                    label={<DateText value={day} />}
                    checked={exclusions.includes(day)}
                    onChange={(e) =>
                      set({
                        ...values,
                        excluded: e.target.checked
                          ? [...new Set([...exclusions, day])]
                          : exclusions.filter((value) => value !== day),
                      })
                    }
                  />
                ))}
              </FormGrid>
            </DetailSection>
          )}
        </>
      )}
      {series && (
        <Textarea
          required
          maxLength={1000}
          label={t("events.reason")}
          value={values.reason}
          onChange={(e) => set({ ...values, reason: e.target.value })}
        />
      )}
    </CommandForm>
  );
}
