import type {
  ReservationRead,
  ReservationSeriesRead,
  SeriesChangeInput,
  SeriesChangePreview,
} from "@bod/api-client";

import { zSeriesChangeInput } from "@bod/api-client/zod.gen";
import {
  Badge,
  Button,
  ChoiceGroup,
  CommandForm,
  ContentColumns,
  DateText,
  DateTimeRangePicker,
  DetailSection,
  ErrorState,
  Input,
  localInstant,
  RecordRow,
  Stack,
  toast,
  useTranslation,
  ValueText,
} from "@bod/core";
import { useState } from "react";

import { useReservationActions, useSeriesPreview } from "../../schedule/api";
import { bookingInterval, reservationReasonKeys } from "../model";

const quantityRule = zSeriesChangeInput.shape.quantity.unwrap().unwrap();
const purposeRule = zSeriesChangeInput.shape.purpose.unwrap().unwrap();

export function SeriesChange({
  series,
  anchor,
  room,
  close,
}: {
  series: ReservationSeriesRead;
  anchor: ReservationRead;
  room: boolean;
  close: () => void;
}) {
  const { t } = useTranslation("reservations");
  const actions = useReservationActions();
  const preview = useSeriesPreview(series.id);
  const [scope, setScope] = useState<SeriesChangeInput["scope"]>("single");
  const [decision, setDecision] = useState<SeriesChangeInput["decision"]>("reschedule");
  const [values, set] = useState({
    starts_at: localInstant(anchor.starts_at),
    ends_at: localInstant(anchor.ends_at),
    purpose: anchor.purpose,
    quantity: anchor.quantity,
  });
  const changing = decision === "reschedule";
  const interval = bookingInterval(values.starts_at, values.ends_at);
  const valid =
    !changing ||
    (interval &&
      purposeRule.safeParse(values.purpose.trim()).success &&
      quantityRule.safeParse(values.quantity).success);
  const body: SeriesChangeInput = {
    scope,
    decision,
    anchor_reservation_id: anchor.id,
    ...(changing && interval ? interval : {}),
    ...(changing && values.purpose.trim() !== anchor.purpose
      ? { purpose: values.purpose.trim() }
      : {}),
    ...(changing && values.quantity !== anchor.quantity ? { quantity: values.quantity } : {}),
  };
  const reviewed =
    preview.isSuccess && JSON.stringify(preview.variables) === JSON.stringify(body)
      ? preview.data
      : null;
  const reset = () => {
    if (!preview.isIdle) preview.reset();
  };
  const update = (patch: Partial<typeof values>) => {
    reset();
    set({ ...values, ...patch });
  };
  return (
    <CommandForm
      feedback={false}
      title={series.resource_name}
      values={{ scope, decision, values }}
      recoverable
      onClose={close}
      disabled={!valid || !reviewed?.confirmation_available}
      submitLabel={t(changing ? "booking.applyChange" : "booking.applyCancel")}
      submitTone={changing ? undefined : "danger"}
      onSubmit={async () => {
        if (!reviewed?.confirmation_available) throw new Error(t("booking.recheck"));
        try {
          return await actions.changeSeries(series.id, {
            ...body,
            expected_preview_revision: reviewed.preview_revision,
          });
        } catch (error) {
          reset();
          throw error;
        }
      }}
      onSaved={() => {
        toast.success(t("booking.changed"));
        close();
      }}
    >
      <ContentColumns layout="paired">
        <Stack>
          <DetailSection title={anchor.purpose}>
            <DateText value={anchor.starts_at} includeTime />
            <ChoiceGroup
              label={t("booking.scope")}
              showLabel
              value={scope}
              layout="wrap"
              onChange={(v) => {
                reset();
                setScope(v === "following" ? "following" : "single");
              }}
              options={[
                { value: "single", label: t("booking.single") },
                { value: "following", label: t("booking.following") },
              ]}
            />
            <ChoiceGroup
              label={t("booking.decision")}
              showLabel
              value={decision}
              layout="wrap"
              onChange={(v) => {
                reset();
                setDecision(v === "cancel" ? "cancel" : "reschedule");
              }}
              options={[
                { value: "reschedule", label: t("edit") },
                { value: "cancel", label: t("cancelRecord") },
              ]}
            />
          </DetailSection>
          {changing && (
            <>
              <DateTimeRangePicker
                required
                value={{ from: values.starts_at, to: values.ends_at }}
                onChange={({ from: starts_at, to: ends_at }) => update({ starts_at, ends_at })}
              />
              {!interval && <p role="alert">{t("booking.intervalHint")}</p>}
              {!room && (
                <Input
                  required
                  type="number"
                  label={t("quantity")}
                  min={quantityRule.minValue ?? undefined}
                  max={quantityRule.maxValue ?? undefined}
                  value={values.quantity}
                  onChange={(e) => update({ quantity: Number(e.target.value) })}
                />
              )}
              <Input
                required
                maxLength={purposeRule.maxLength ?? undefined}
                label={t("purpose")}
                value={values.purpose}
                onChange={(e) => update({ purpose: e.target.value })}
              />
            </>
          )}
          <div className="page-actions">
            <Button
              type="button"
              variant={reviewed?.confirmation_available ? "secondary" : "primary"}
              disabled={!valid || preview.isPending}
              onClick={() => preview.mutate(body)}
            >
              {t("booking.preview")}
            </Button>
          </div>
          {preview.isError && <ErrorState error={preview.error} />}
        </Stack>
        <DetailSection title={t("booking.impact")}>
          {reviewed ? (
            <ChangeSummary room={room} result={reviewed} />
          ) : (
            <p>{t(preview.isPending ? "booking.reviewing" : "booking.recheck")}</p>
          )}
        </DetailSection>
      </ContentColumns>
    </CommandForm>
  );
}

function ChangeSummary({ result, room }: { result: SeriesChangePreview; room: boolean }) {
  const { t } = useTranslation("reservations");
  return (
    <>
      {Array.from(new Set(result.issues.map((issue) => issue.reason))).map((reason) => (
        <ValueText key={reason} tone="warning">
          {t(
            reason === "reservation_series_past_occurrence"
              ? "booking.past"
              : (reservationReasonKeys[reason as keyof typeof reservationReasonKeys] ??
                  "booking.conflict"),
          )}
        </ValueText>
      ))}
      {result.skipped_cancelled_count > 0 && (
        <p>{t("booking.skipped", { count: result.skipped_cancelled_count })}</p>
      )}
      <ul className="ui-plain-list">
        {result.entries.map((row) => (
          <RecordRow
            key={row.reservation_id}
            title={<DateText value={row.previous_starts_at} includeTime />}
          >
            {row.decision === "cancel" ? (
              <Badge kind="status" tone="warning">
                {t("booking.willCancel")}
              </Badge>
            ) : (
              row.starts_at &&
              row.ends_at && (
                <>
                  <span>
                    {t("booking.newTime")} <DateText value={row.starts_at} includeTime />
                    {" – "}
                    <DateText value={row.ends_at} includeTime />
                  </span>
                  <span>{row.purpose}</span>
                  {!room && <span>{t("units", { count: row.quantity })}</span>}
                </>
              )
            )}
          </RecordRow>
        ))}
      </ul>
    </>
  );
}
