import type { ReservationRead } from "@bod/api-client";

import {
  Checkbox,
  ChoiceGroup,
  CommandForm,
  ContentColumns,
  DateText,
  DateTimeRangePicker,
  DetailSection,
  EmptyState,
  ErrorState,
  Input,
  isUncertainCommandError,
  LoadingState,
  localInstant,
  NavigationButton,
  RecordRow,
  requireValue,
  Select,
  Stack,
  schoolInstant,
  schoolTimeZone,
  useExtension,
  useTranslation,
} from "@bod/core";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { useReservationActions } from "../../schedule/api";
import { type BookingWindow, bookingQueries } from "../api";
import { bookingInterval, initialQuantity, purposeLimit, quantityRule, repeatRule } from "../model";
import { AvailabilitySummary } from "./AvailabilitySummary";
import { SeriesAvailability } from "./SeriesAvailability";

const durations = [45, 60, 90];

function presetMinutes(interval: BookingWindow | null) {
  if (!interval) return null;
  const minutes = (Date.parse(interval.ends_at) - Date.parse(interval.starts_at)) / 60000;
  return durations.includes(minutes) ? minutes : null;
}

// pro upravu rezervace, pred ulozenim zachovej kontrolu dostupnosti.
export function BookingEditor({
  initialResource = "",
  initialDay = "",
  initialInterval,
  weekly = false,
  reservation,
  onClose,
  onSaved,
}: {
  initialResource?: string;
  initialDay?: string;
  initialInterval?: BookingWindow;
  weekly?: boolean;
  reservation?: ReservationRead;
  onClose: () => void;
  onSaved?: (result: unknown) => void;
}) {
  const { t } = useTranslation("reservations");
  const TransferLink = useExtension("rooms.transfer-link");
  const actions = useReservationActions();
  const client = useQueryClient();
  const preset = reservation ?? initialInterval;
  const [values, set] = useState({
    resource_id: reservation?.resource_id ?? initialResource,
    starts_at: preset ? localInstant(preset.starts_at) : initialDay ? `${initialDay}T08:00` : "",
    ends_at: preset ? localInstant(preset.ends_at) : initialDay ? `${initialDay}T08:45` : "",
    quantity: reservation?.quantity ?? initialQuantity,
    purpose: reservation?.purpose ?? "",
  });
  const [minutes, setMinutes] = useState(() => (preset ? presetMinutes(preset) : 45));
  const endAfter = (start: string, length: number) => {
    try {
      return localInstant(
        new Date(Date.parse(schoolInstant(start)) + length * 60000).toISOString(),
      );
    } catch {
      return "";
    }
  };
  const [showOccupancy, setShowOccupancy] = useState(false);
  const [showSeries, setShowSeries] = useState(weekly);
  const [repeats, setRepeats] = useState(4);
  const [excluded, setExcluded] = useState<string[]>([]);
  const purpose = values.purpose.trim();
  const [previewPurpose, setPreviewPurpose] = useState(purpose);
  useEffect(() => {
    if (!showSeries || purpose === previewPurpose) return;
    const timer = setTimeout(() => setPreviewPurpose(purpose), 250);
    return () => clearTimeout(timer);
  }, [showSeries, purpose, previewPurpose]);
  const interval = bookingInterval(values.starts_at, values.ends_at);
  const validQuantity = quantityRule.safeParse(values.quantity).success;
  const resources = useQuery(bookingQueries.resources());
  const needsList = !reservation && !initialInterval && validQuantity && !showSeries;
  const available = useQuery(bookingQueries.available(interval, values.quantity, needsList));
  const availability = useQuery(
    bookingQueries.availability(
      values.resource_id,
      showSeries ? null : interval,
      values.quantity,
      reservation?.id ?? "",
    ),
  );
  const occupancy = useQuery({
    ...bookingQueries.occupancy(values.resource_id, interval),
    enabled: !showSeries && showOccupancy && !!values.resource_id && !!interval,
  });
  const seriesWindow =
    interval &&
    Date.parse(`${values.ends_at}:00Z`) - Date.parse(`${values.starts_at}:00Z`) <= 7 * 86400000;
  const seriesBody =
    showSeries &&
    seriesWindow &&
    validQuantity &&
    values.resource_id &&
    repeatRule.safeParse(repeats).success
      ? {
          resource_id: values.resource_id,
          ...requireValue(interval),
          quantity: values.quantity,
          timezone: schoolTimeZone(),
          repeat_count: repeats,
          purpose: previewPurpose || null,
          excluded_dates: excluded,
        }
      : null;
  const series = useQuery({
    ...bookingQueries.series(seriesBody),
    placeholderData: (previous) =>
      seriesBody &&
      previous?.resource_id === seriesBody.resource_id &&
      previous.entries.length === repeats &&
      previous.entries[0]?.local_date === values.starts_at.slice(0, 10)
        ? previous
        : undefined,
  });
  const ready =
    seriesBody &&
    series.isSuccess &&
    !series.isPlaceholderData &&
    series.fetchStatus === "idle" &&
    purpose === previewPurpose &&
    series.data.confirmation_available &&
    series.data.entries.every(
      (row) => row.status === "excluded" || (row.status === "available" && row.verified),
    );
  const selected = resources.data?.find((row) => row.id === values.resource_id);
  const unavailable =
    !!initialInterval && resources.isSuccess && (!selected?.is_active || selected.kind !== "room");
  const listReady = !needsList || (available.isSuccess && available.fetchStatus === "idle");
  const checked = availability.isSuccess && availability.fetchStatus === "idle";
  const bookable = checked && availability.data.available && availability.data.verified;
  const supply = new Map(
    (needsList && listReady ? available.data : [])?.map((item) => [item.id, item]),
  );
  const mismatch = needsList && listReady && bookable && !supply.has(values.resource_id);
  if (!bookable) supply.delete(values.resource_id);
  const options =
    reservation || initialInterval || !interval || showSeries
      ? (resources.data ?? []).filter((row) => row.is_active || row.id === values.resource_id)
      : (resources.data ?? []).filter((row) => row.id === values.resource_id || supply.has(row.id));
  return (
    <CommandForm
      recoverable
      errorKey={JSON.stringify([showSeries, values.resource_id, interval, values.quantity])}
      title={
        initialInterval && selected
          ? t("booking.bookRoom", { name: selected.name })
          : t(reservation ? "booking.edit" : "newReservation")
      }
      feedback={reservation ? "saved" : false}
      submitLabel={
        showSeries
          ? t("booking.reserveSeries", {
              count: seriesBody ? repeats - excluded.length : 0,
            })
          : t(reservation ? "booking.saveChanges" : "booking.reserveTerm")
      }
      values={showSeries ? { ...values, repeats, excluded } : values}
      onClose={onClose}
      onSaved={onSaved}
      disabled={
        !interval ||
        !validQuantity ||
        (!!initialInterval && (!resources.isSuccess || unavailable)) ||
        !values.purpose.trim() ||
        (showSeries ? !ready : !listReady || !bookable || mismatch) ||
        reservation?.status === "cancelled"
      }
      onSubmit={async () => {
        if (showSeries) {
          if (!ready || !seriesBody || !series.data) throw new Error(t("booking.recheck"));
          return actions.reserveSeries({
            ...seriesBody,
            expected_preview_revision: series.data.preview_revision,
          });
        }
        if (!bookable || !listReady || mismatch) throw new Error(t("booking.recheck"));
        const body = {
          ...requireValue(interval),
          quantity: values.quantity,
          purpose: values.purpose.trim(),
        };
        try {
          return await (reservation
            ? actions.update(reservation.id, { ...body, expected_revision: reservation.revision })
            : actions.reserve({ ...body, resource_id: values.resource_id }));
        } catch (error) {
          if (
            error instanceof Error &&
            "reason" in error &&
            (error.reason === "reservation_capacity_exceeded" ||
              error.reason === "reservation_coverage_unverified") &&
            !isUncertainCommandError(error)
          ) {
            const keys = [
              bookingQueries.available(interval, values.quantity, needsList).queryKey,
              bookingQueries.availability(
                values.resource_id,
                interval,
                values.quantity,
                reservation?.id ?? "",
              ).queryKey,
              bookingQueries.occupancy(values.resource_id, interval).queryKey,
            ];
            for (const queryKey of keys) void client.resetQueries({ queryKey, exact: true });
          }
          throw error;
        }
      }}
    >
      <ContentColumns layout="paired">
        <Stack>
          <DateTimeRangePicker
            required
            endForStart={minutes ? (start) => endAfter(start, minutes) : undefined}
            value={{ from: values.starts_at, to: values.ends_at }}
            onChange={({ from: starts_at, to: ends_at }) => {
              if (starts_at.slice(0, 10) !== values.starts_at.slice(0, 10)) setExcluded([]);
              setMinutes(presetMinutes(bookingInterval(starts_at, ends_at)));
              set({ ...values, starts_at, ends_at });
            }}
          />
          <ChoiceGroup
            label={t("duration")}
            stretch={false}
            variant="filter"
            layout="wrap"
            options={durations.map((value) => ({
              value: String(value),
              label: t("minutes", { count: value }),
            }))}
            value={minutes ? String(minutes) : ""}
            onChange={(value) => {
              setMinutes(Number(value));
              if (values.starts_at)
                set({ ...values, ends_at: endAfter(values.starts_at, Number(value)) });
            }}
          />
          {values.starts_at && values.ends_at && !interval && (
            <p role="alert">{t("booking.intervalHint")}</p>
          )}
          {selected?.kind !== "room" && !initialInterval && (
            <Input
              required
              type="number"
              min={quantityRule.minValue ?? undefined}
              max={quantityRule.maxValue ?? undefined}
              label={t("quantity")}
              value={values.quantity}
              onChange={(e) => set({ ...values, quantity: Number(e.target.value) })}
            />
          )}
        </Stack>
        <Stack>
          {" "}
          {!initialInterval && !reservation && options.length > 0 && options.length <= 8 ? (
            <ChoiceGroup
              label={t("resource")}
              showLabel
              layout="cards"
              value={values.resource_id}
              onChange={(resource_id) =>
                set({
                  ...values,
                  resource_id,
                  quantity:
                    options.find((item) => item.id === resource_id)?.kind === "room"
                      ? 1
                      : values.quantity,
                })
              }
              options={options.map((item) => {
                const free = supply.get(item.id);
                return {
                  value: item.id,
                  label: item.name,
                  description: free
                    ? free.verified
                      ? item.kind === "room"
                        ? t("room")
                        : t("units", { count: free.available_quantity })
                      : t("unverified")
                    : t(item.kind),
                };
              })}
            />
          ) : (
            !initialInterval && (
              <Select
                required
                searchable
                disabled={!!reservation}
                label={t("resource")}
                value={values.resource_id}
                onValueChange={(resource_id) =>
                  set({
                    ...values,
                    resource_id,
                    quantity:
                      resources.data?.find((row) => row.id === resource_id)?.kind === "room"
                        ? 1
                        : values.quantity,
                  })
                }
              >
                <option value="">{t("booking.choose")}</option>
                {options.map((row) => {
                  const result = supply.get(row.id);
                  return (
                    <option data-category={t(row.kind)} key={row.id} value={row.id}>
                      {result
                        ? t(result.verified ? "whenFree" : "noVerified", {
                            name: row.name,
                            count: result.available_quantity,
                          })
                        : row.name}
                    </option>
                  );
                })}
                {values.resource_id && !selected && reservation && (
                  <option value={values.resource_id}>
                    {reservation.resource_name ?? t("resource")}
                  </option>
                )}
              </Select>
            )
          )}
          {(resources.isPending || available.isFetching) && <LoadingState layout="inline" />}
          {unavailable && <p role="alert">{t("booking.roomGone")}</p>}
          {resources.error && (
            <ErrorState error={resources.error} onRetry={() => resources.refetch()} />
          )}
          {available.error && !reservation && (
            <ErrorState error={available.error} onRetry={() => available.refetch()} />
          )}
          {!reservation &&
            !initialInterval &&
            !showSeries &&
            interval &&
            available.isSuccess &&
            !available.data.length && <p>{t("booking.noAvailable")}</p>}
          <Input
            required
            maxLength={purposeLimit}
            label={t("purpose")}
            value={values.purpose}
            onChange={(e) => set({ ...values, purpose: e.target.value })}
          />
          {!showSeries && interval && values.resource_id && validQuantity && (
            <DetailSection title={t("booking.availability")}>
              {needsList && available.isError ? null : mismatch ? (
                <ErrorState
                  message={t("booking.mismatch")}
                  onRetry={() => {
                    void available.refetch();
                    void availability.refetch();
                  }}
                />
              ) : !listReady || availability.isPending || availability.fetchStatus !== "idle" ? (
                <LoadingState layout="inline" />
              ) : availability.error ? (
                <ErrorState error={availability.error} onRetry={() => availability.refetch()} />
              ) : (
                availability.data && (
                  <AvailabilitySummary room={selected?.kind === "room"} value={availability.data} />
                )
              )}
              <div className="page-actions">
                {TransferLink && selected?.room_id && <TransferLink from={selected.room_id} />}
                <NavigationButton
                  size="default"
                  aria-expanded={showOccupancy}
                  onClick={() => setShowOccupancy(!showOccupancy)}
                >
                  {t(showOccupancy ? "booking.hideOccupancy" : "booking.showOccupancy")}
                </NavigationButton>
              </div>
              {showOccupancy && (
                <>
                  <p>{t("booking.occupancyHint")}</p>
                  {occupancy.isPending || occupancy.fetchStatus !== "idle" ? (
                    <LoadingState />
                  ) : occupancy.error ? (
                    <ErrorState error={occupancy.error} onRetry={() => occupancy.refetch()} />
                  ) : !occupancy.data?.intervals.length ? (
                    <EmptyState title={t("booking.noOccupancy")} />
                  ) : (
                    <ul className="ui-plain-list" aria-label={t("booking.occupancy")}>
                      {occupancy.data.intervals.map((row) => (
                        <RecordRow
                          key={row.starts_at + row.ends_at}
                          title={
                            <>
                              <DateText value={row.starts_at} includeTime />
                              {" – "}
                              <DateText value={row.ends_at} includeTime />
                            </>
                          }
                        >
                          <span>
                            {t("booking.seriesReserved", { count: row.reserved_quantity })}
                          </span>
                        </RecordRow>
                      ))}
                    </ul>
                  )}
                </>
              )}
            </DetailSection>
          )}
          {!reservation && (
            <DetailSection title={t("booking.series")}>
              <Checkbox
                label={t("booking.checkSeries")}
                checked={showSeries}
                onChange={(e) => setShowSeries(e.target.checked)}
              />
              {showSeries && (
                <>
                  <p>{t("booking.seriesHint")}</p>
                  <Input
                    type="number"
                    min={repeatRule.minValue ?? undefined}
                    max={repeatRule.maxValue ?? undefined}
                    label={t("booking.repeatCount")}
                    value={repeats}
                    onChange={(e) => {
                      setExcluded([]);
                      setRepeats(Number(e.target.value));
                    }}
                  />
                  {!seriesBody ? (
                    <p>{t("booking.seriesInterval")}</p>
                  ) : series.isPending ? (
                    <LoadingState />
                  ) : series.error ? (
                    <ErrorState error={series.error} onRetry={() => series.refetch()} />
                  ) : (
                    series.data && (
                      <SeriesAvailability
                        room={selected?.kind === "room"}
                        entries={series.data.entries}
                        excluded={excluded}
                        checking={series.isPlaceholderData || previewPurpose !== purpose}
                        blockers={series.data.blockers}
                        toggle={(day) =>
                          setExcluded((days) =>
                            days.includes(day)
                              ? days.filter((item) => item !== day)
                              : [...days, day],
                          )
                        }
                        choose={(from, to) => {
                          setShowSeries(false);
                          setExcluded([]);
                          setMinutes(presetMinutes({ starts_at: from, ends_at: to }));
                          set({
                            ...values,
                            starts_at: localInstant(from),
                            ends_at: localInstant(to),
                          });
                        }}
                      />
                    )
                  )}
                </>
              )}
            </DetailSection>
          )}
        </Stack>
      </ContentColumns>
    </CommandForm>
  );
}
