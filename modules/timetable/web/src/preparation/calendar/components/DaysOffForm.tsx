import type { CalendarSelection, DayOffPeriod } from "@bod/api-client";
import type { ApiError, Row } from "@bod/core";

import {
  addDays,
  Button,
  Checkbox,
  ChoiceGroup,
  CommandForm,
  DateRangePicker,
  DetailSection,
  dateLabel,
  ErrorState,
  Inline,
  InlineNotice,
  Input,
  LoadingState,
  Select,
  Stack,
  SupportingText,
  toast,
  useTranslation,
  useWorkspaceRefresh,
} from "@bod/core";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";

import { usePlanningCommand } from "../../../workspace/hooks/usePlanningCommand";
import { applyCalendarBatch, calendarBatchQueries, calendarBatchScope } from "../api";
import { holidaySource, type TermKind, termKinds } from "../czech-terms";
import { DayDecisionList } from "./CalendarBatchHistory";

const choices = ["holiday", "break", "director", "custom"] as const;
type PresetChoice = (typeof choices)[number];

const presetKind: Record<PresetChoice, DayOffPeriod["kind"]> = {
  holiday: "holiday",
  break: "vacation",
  director: "director_day",
  custom: "other",
};

export function DaysOffForm({
  initialMode,
  year,
  month,
  plan,
  onClose,
  onSaved,
}: {
  initialMode: "manual" | "auto";
  year: Row;
  month: string;
  days?: Row[];
  plan: Row;
  onClose: () => void;
  onSaved: (date: string) => void;
}) {
  const { t } = useTranslation("timetable");
  const planId = String(plan.id);
  const queryClient = useQueryClient();
  const refresh = useWorkspaceRefresh();
  const command = usePlanningCommand();

  const [mode, setMode] = useState<"manual" | "auto">(initialMode);
  const [period, setPeriod] = useState({ from: "", to: "" });
  const [preset, setPreset] = useState<PresetChoice>("holiday");
  const [note, setNote] = useState("");
  const [district, setDistrict] = useState("");
  const [selectedKinds, setKinds] = useState<TermKind[]>(() =>
    termKinds.filter((kind) => kind !== "summer"),
  );
  const [selectedDays, setSelectedDays] = useState<string[] | null>(null);

  const proposalsQuery = useQuery(
    calendarBatchQueries.proposals(planId, district || null, !plan.frozen_at),
  );
  const proposalsUnsupported =
    (proposalsQuery.error as ApiError | null)?.reason === "calendar_year_unsupported";
  const catalog = proposalsQuery.data;

  const reason = preset === "custom" ? note : t(`daysOff.${preset}`);
  const yearStart = String(year.starts_on);
  const yearEnd = String(year.ends_on);
  const manualRangeValid =
    !!period.from &&
    !!period.to &&
    period.from <= period.to &&
    period.from >= yearStart &&
    period.to < yearEnd;

  const activeProposalIds = useMemo(
    () => selectedKinds.filter((kind) => kind !== "spring" || !!district),
    [selectedKinds, district],
  );

  const selection = useMemo<CalendarSelection | null>(() => {
    if (plan.frozen_at) return null;
    if (mode === "auto") {
      if (!catalog || activeProposalIds.length === 0) return null;
      return {
        periods: [],
        proposals: {
          ids: activeProposalIds,
          version: catalog.version,
          region: district || null,
        },
        ...(selectedDays ? { selected_days: selectedDays } : {}),
      };
    }
    if (!manualRangeValid || !reason.trim()) return null;
    return {
      periods: [
        {
          starts_on: period.from,
          ends_on: addDays(period.to, 1),
          kind: presetKind[preset],
          source: "manual",
          version: "1",
          reason: reason.trim(),
        },
      ],
      ...(selectedDays ? { selected_days: selectedDays } : {}),
    };
  }, [
    plan.frozen_at,
    mode,
    catalog,
    activeProposalIds,
    district,
    selectedDays,
    manualRangeValid,
    reason,
    period.from,
    period.to,
    preset,
  ]);

  const previewQuery = useQuery(calendarBatchQueries.preview(planId, selection));
  const preview = previewQuery.data;
  const addDaysList = useMemo(
    () => (preview?.days ?? []).filter((day) => day.status === "add"),
    [preview],
  );
  const conflictDays = useMemo(
    () => (preview?.days ?? []).filter((day) => day.status === "conflict"),
    [preview],
  );
  const addCount = preview?.counts.add ?? 0;
  const matchCount = preview?.counts.match ?? 0;
  const skipCount = preview?.counts.skip ?? 0;
  const conflictCount = preview?.counts.conflict ?? 0;
  const canConfirm = !!selection && !!preview?.confirmation_available && !plan.frozen_at;

  const groupedCatalog = useMemo(() => {
    const map = new Map<TermKind, DayOffPeriod[]>();
    for (const item of catalog?.periods ?? []) {
      const id = item.proposal_id as TermKind | null | undefined;
      if (!id) continue;
      const list = map.get(id) ?? [];
      list.push(item);
      map.set(id, list);
    }
    return map;
  }, [catalog]);

  const catalogSource = catalog?.periods.find((item) => item.proposal_id !== "public")?.source;
  const values = { mode, period, preset, note, district, selectedKinds, selectedDays };

  return (
    <CommandForm
      feedback={false}
      presentation="dialog"
      title={t("daysOff.title")}
      values={values}
      errorKey={JSON.stringify([values, preview?.revision ?? ""])}
      disabled={!canConfirm || previewQuery.isFetching}
      onClose={onClose}
      submitLabel={t("daysOff.submit", { count: addCount })}
      onSubmit={async () => {
        if (!selection || !preview || !canConfirm) return;
        await command("calendar.days_off", preview.revision, selection, (body) =>
          applyCalendarBatch(planId, body),
        );
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: calendarBatchScope }),
          refresh(),
        ]);
      }}
      onSaved={() => {
        toast.success(t("daysOff.saved", { count: addCount }));
        onSaved(addDaysList[0]?.calendar_date ?? period.from);
      }}
    >
      <SupportingText>{t("daysOff.hint")}</SupportingText>
      {!proposalsUnsupported ? (
        <ChoiceGroup
          variant="filter"
          label={t("terms.mode")}
          options={[
            { value: "manual", label: t("terms.manual") },
            { value: "auto", label: t("terms.auto") },
          ]}
          value={mode}
          onChange={(value) => {
            setMode(value);
            setSelectedDays(null);
          }}
        />
      ) : (
        <SupportingText>{t("terms.unavailable")}</SupportingText>
      )}

      {mode === "auto" && !proposalsUnsupported ? (
        proposalsQuery.isPending ? (
          <LoadingState />
        ) : proposalsQuery.error ? (
          <ErrorState error={proposalsQuery.error} onRetry={() => proposalsQuery.refetch()} />
        ) : catalog ? (
          <>
            <SupportingText>
              {t("terms.hint")}{" "}
              {catalogSource && (
                <>
                  <a className="ui-link" href={catalogSource} target="_blank" rel="noreferrer">
                    {t("terms.source")}
                  </a>
                  {", "}
                </>
              )}
              <a className="ui-link" href={holidaySource} target="_blank" rel="noreferrer">
                {t("terms.law")}
              </a>
            </SupportingText>
            <Select
              searchable
              label={t("terms.district")}
              value={district}
              onValueChange={(value) => {
                setDistrict(value);
                setSelectedDays(null);
              }}
            >
              <option value="">{t("terms.skip")}</option>
              {catalog.regions.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </Select>
            <Stack spacing="label">
              {termKinds.map((kind) => {
                const items = groupedCatalog.get(kind) ?? [];
                const first = items[0]?.starts_on;
                const lastPeriod = items.at(-1);
                const last = lastPeriod ? addDays(lastPeriod.ends_on, -1) : undefined;
                if (kind !== "spring" && (!first || !last)) return null;
                return (
                  <Checkbox
                    key={kind}
                    checked={selectedKinds.includes(kind)}
                    onChange={(event) => {
                      setSelectedDays(null);
                      setKinds(
                        event.target.checked
                          ? [...selectedKinds, kind]
                          : selectedKinds.filter((item) => item !== kind),
                      );
                    }}
                    label={
                      <>
                        <span className="block">{t(`terms.${kind}`)}</span>
                        {kind === "spring" && !district ? (
                          <SupportingText as="span">{t("terms.springNeedsRegion")}</SupportingText>
                        ) : (
                          kind !== "public" &&
                          first &&
                          last && (
                            <SupportingText as="span">
                              {dateLabel(first)}
                              {last !== first && (
                                <>
                                  {kind === "autumn" ? ", " : " – "}
                                  {dateLabel(last)}
                                </>
                              )}
                            </SupportingText>
                          )
                        )}
                      </>
                    }
                  />
                );
              })}
            </Stack>
          </>
        ) : null
      ) : (
        <>
          <DateRangePicker
            required
            label={t("daysOff.period")}
            value={period}
            initialMonth={month}
            min={yearStart}
            max={addDays(yearEnd, -1)}
            onChange={(value) => {
              setPeriod(value);
              setSelectedDays(null);
            }}
            reserveErrors={[t("daysOff.invalid")]}
            error={period.from && period.to && !manualRangeValid ? t("daysOff.invalid") : undefined}
          />
          <Select
            label={t("daysOff.preset")}
            value={preset}
            onValueChange={(value) => {
              setPreset(value as PresetChoice);
              setSelectedDays(null);
            }}
          >
            {choices.map((key) => (
              <option key={key} value={key}>
                {t(`daysOff.${key}`)}
              </option>
            ))}
          </Select>
          {preset === "custom" && (
            <Input
              required
              label={t("copy.reason")}
              value={note}
              onChange={(event) => {
                setNote(event.target.value);
                setSelectedDays(null);
              }}
            />
          )}
        </>
      )}

      {selection &&
        (previewQuery.isPending ? (
          <SupportingText role="status">{t("daysOff.loadingPreview")}</SupportingText>
        ) : previewQuery.error ? (
          <ErrorState error={previewQuery.error} onRetry={() => previewQuery.refetch()} />
        ) : preview ? (
          <>
            <strong role="status">
              {addCount ? t("daysOff.count", { count: addCount }) : t("daysOff.none")}
            </strong>
            <SupportingText>{t("daysOff.atomic")}</SupportingText>
            {conflictCount > 0 && (
              <InlineNotice
                kind="locked"
                title={t("daysOff.conflicts", { count: conflictCount })}
                description={t("daysOff.preserved")}
                actions={
                  addDaysList.length > 0 ? (
                    <Button
                      variant="secondary"
                      onClick={() => setSelectedDays(addDaysList.map((day) => day.calendar_date))}
                    >
                      {t("daysOff.excludeConflicts")}
                    </Button>
                  ) : undefined
                }
              />
            )}
            {selectedDays && (
              <Inline>
                <Button variant="secondary" onClick={() => setSelectedDays(null)}>
                  {t("daysOff.resetSelection")}
                </Button>
              </Inline>
            )}
            {matchCount > 0 && (
              <SupportingText>{t("daysOff.alreadyFree", { count: matchCount })}</SupportingText>
            )}
            {skipCount > 0 && (
              <SupportingText>{t("daysOff.skipped", { count: skipCount })}</SupportingText>
            )}
            {preview.days.length > 0 && (
              <DetailSection
                title={conflictDays.length > 0 ? t("daysOff.preserved") : t("terms.preview")}
              >
                <DayDecisionList days={preview.days} />
              </DetailSection>
            )}
          </>
        ) : null)}
    </CommandForm>
  );
}
