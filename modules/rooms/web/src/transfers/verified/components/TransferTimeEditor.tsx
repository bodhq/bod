import type { TransferTimeRead } from "@bod/api-client/types.gen";

import {
  Button,
  ChoiceGroup,
  CommandForm,
  DateText,
  Dialog,
  ErrorState,
  FormNavigation,
  Input,
  LoadingState,
  NavigationButton,
  observeScrollEdges,
  Stack,
  Textarea,
  toast,
  useConfirm,
  useFormNavigation,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { ArrowRightLeft } from "lucide-react";
import { useState } from "react";

import { roomLimits } from "../../../workspace/limits";
import { transferTimeDetail, useTransferTimeCommand, useTravelBatch } from "../api";
import { type RoomStop, useTravelDuration } from "../hooks/useTransferDirectory";

interface EditorProps {
  from: RoomStop;
  targets: RoomStop[];
  batch: boolean;
  onClose: () => void;
  onSaved: () => void;
  swap: (id: string) => void;
}

function useDirection(from: string, to: string, enabled: boolean) {
  return useQuery({ ...transferTimeDetail(from, to), enabled });
}

export function TransferTimeEditor(props: EditorProps) {
  const { t } = useTranslation("rooms");
  const to = props.targets[0]?.id ?? "";
  const outgoing = useDirection(props.from.id, to, !props.batch);
  const reverse = useDirection(to, props.from.id, !props.batch);
  if (!props.batch && !outgoing.data)
    return (
      <Dialog
        open
        title={
          props.targets[0]
            ? t("plan.routeName", { from: props.from.code, to: props.targets[0].code })
            : t("verified.editTitle")
        }
        onClose={props.onClose}
        showCancel
      >
        {outgoing.error ? (
          <ErrorState error={outgoing.error} onRetry={() => outgoing.refetch()} />
        ) : (
          <LoadingState />
        )}
      </Dialog>
    );
  return (
    <FormNavigation>
      <TimeForm
        {...props}
        initial={outgoing.data}
        reverse={reverse.data}
        reverseError={reverse.error}
        retryReverse={() => void reverse.refetch()}
      />
    </FormNavigation>
  );
}

function TimeForm({
  from,
  targets,
  batch,
  onClose,
  onSaved,
  swap,
  initial,
  reverse,
  reverseError,
  retryReverse,
}: EditorProps & {
  initial?: TransferTimeRead;
  reverse?: TransferTimeRead;
  reverseError: unknown;
  retryReverse: () => void;
}) {
  const { t } = useTranslation("rooms");
  const { submit } = useTransferTimeCommand();
  const [baseline] = useState(initial);
  const [removing, setRemoving] = useState(false);
  const navigate = useFormNavigation();
  const confirm = useConfirm();
  const target = targets[0];
  const [values, set] = useState({
    minutes: baseline?.known ? String(Math.floor((baseline.seconds ?? 0) / 60)) : "",
    seconds: String((baseline?.seconds ?? 0) % 60),
    source: baseline?.source ?? "",
  });
  const minutes = Number(values.minutes),
    seconds = Number(values.seconds);
  const total = minutes * 60 + seconds;
  const valid =
    !!values.minutes.trim() &&
    !!values.seconds.trim() &&
    Number.isInteger(minutes) &&
    Number.isInteger(seconds) &&
    minutes >= 0 &&
    seconds >= 0 &&
    seconds < 60 &&
    total <= roomLimits.transferSeconds &&
    !!values.source.trim();
  const same =
    baseline?.known && total === baseline.seconds && values.source.trim() === baseline.source;
  const [review, setReview] = useState("");
  const draftKey = JSON.stringify(values);
  const { plan, ready, apply } = useTravelBatch(
    from.id,
    targets.map((row) => row.id),
    total,
    values.source.trim(),
    batch && valid && review === draftKey,
  );
  const problem = plan.data?.conflict
    ? targets.find((row) => row.id === plan.data?.conflict)
    : targets[(plan.data?.preview.blocked_row ?? 0) - 1];
  const duration = useTravelDuration();
  if (!target) return null;
  return (
    <CommandForm
      feedback={false}
      presentation="dialog"
      recoverable
      title={batch ? t("routes.shared") : t("plan.routeName", { from: from.code, to: target.code })}
      values={values}
      busy={removing}
      onClose={onClose}
      disabled={!valid || !!same || (batch && !ready)}
      submitLabel={batch ? t("routes.saveCount", { count: targets.length }) : t("verified.save")}
      onSubmit={async () => {
        if (batch) return apply();
        if (!baseline) throw new Error(t("routes.reviewAgain"));
        return submit(
          from.id,
          target.id,
          { remove: false, seconds: total, source: values.source.trim() },
          baseline.revision,
        );
      }}
      onSaved={(result) => {
        const { saved, skipped } = result as { saved: number; skipped: number };
        if (skipped) toast.warning(t("routes.skipped", { saved, skipped }));
        else toast.success(t("routes.saved", { saved, skipped }));
        onSaved();
      }}
    >
      {batch ? (
        <Stack spacing="compact">
          <strong>{from.label}</strong>
          <ul ref={observeScrollEdges} className="route-list">
            {targets.map((r) => (
              <li key={r.id}>{r.label}</li>
            ))}
          </ul>
          <p>{t("routes.individual")}</p>
        </Stack>
      ) : (
        <div className="route-context">
          <p>
            {t("verified.from")} <strong>{from.label}</strong>
          </p>
          <p>
            {t("verified.to")} <strong>{target.label}</strong>
          </p>
          <div className="route-summary">
            {reverseError ? (
              <ErrorState error={reverseError} onRetry={retryReverse} />
            ) : (
              <span>
                {t("routes.reverse", {
                  time: reverse
                    ? reverse.known && reverse.seconds != null
                      ? duration(reverse.seconds)
                      : t("verified.unknown")
                    : t("verified.loading"),
                })}
              </span>
            )}
            <NavigationButton size="default" onClick={() => navigate(() => swap(target.id))}>
              <ArrowRightLeft aria-hidden="true" />
              {t("routes.switch")}
            </NavigationButton>
          </div>
        </div>
      )}
      <ChoiceGroup
        layout="wrap"
        variant="filter"
        stretch={false}
        label={t("verified.duration")}
        value={values.minutes ? String(total) : ""}
        options={[30, 60, 120, 180, 300, 600].map((n) => ({
          value: String(n),
          label: duration(n),
        }))}
        onChange={(v) =>
          set({
            ...values,
            minutes: String(Math.floor(Number(v) / 60)),
            seconds: String(Number(v) % 60),
          })
        }
      />
      <div className="route-clock">
        <Input
          type="number"
          label={t("verified.minutes")}
          min={0}
          max={Math.floor(roomLimits.transferSeconds / 60)}
          step={1}
          required
          value={values.minutes}
          onChange={(e) => set({ ...values, minutes: e.target.value })}
        />
        <Input
          type="number"
          label={t("verified.seconds")}
          min={0}
          max={59}
          step={1}
          required
          value={values.seconds}
          onChange={(e) => set({ ...values, seconds: e.target.value })}
        />
      </div>
      {values.minutes !== "" && total === 0 && <p role="status">{t("verified.zeroHint")}</p>}
      <Textarea
        label={t("verified.source")}
        placeholder={t("verified.sourceHint")}
        required
        rows={2}
        maxLength={roomLimits.transferSource}
        value={values.source}
        onChange={(e) => set({ ...values, source: e.target.value })}
      />
      {batch && (
        <Stack>
          {targets.length > 500 ? (
            <p role="alert">{t("routes.overLimit")}</p>
          ) : (
            <div>
              <Button
                type="button"
                variant="secondary"
                disabled={!valid}
                isLoading={plan.isFetching}
                onClick={() => {
                  if (draftKey === review) void plan.refetch();
                  else setReview(draftKey);
                }}
              >
                {t("routes.check")}
              </Button>
            </div>
          )}
          {review === draftKey &&
            (plan.error ? (
              <ErrorState error={plan.error} onRetry={plan.refetch} />
            ) : (
              plan.data &&
              !plan.isFetching &&
              (ready ? (
                <p role="status">
                  {t("routes.impact", { count: plan.data.preview.affected_entry_ids.length })}
                </p>
              ) : (
                <p role="alert">
                  {t(plan.data.conflict ? "routes.existing" : "routes.blocked", {
                    room: problem?.label ?? from.label,
                  })}
                </p>
              ))
            ))}
        </Stack>
      )}
      {!batch && baseline?.known && (
        <div className="route-summary">
          <span>
            {t("verified.updated")}{" "}
            {baseline.updated_at && <DateText value={baseline.updated_at} includeTime />}
          </span>
          <Button
            variant="secondary"
            tone="danger"
            disabled={values.minutes.trim() === "" || !same}
            onClick={() =>
              confirm({
                title: t("verified.removeTitle"),
                description: t("routes.removeHint", {
                  from: from.code,
                  to: target.code,
                  time: duration(baseline.seconds ?? 0),
                }),
                destructive: true,
                confirmLabel: t("verified.remove"),
                feedback: "removed",
                onConfirm: async () => {
                  setRemoving(true);
                  try {
                    await submit(from.id, target.id, { remove: true }, baseline.revision);
                    onSaved();
                  } finally {
                    setRemoving(false);
                  }
                },
              })
            }
          >
            {t("verified.remove")}
          </Button>
        </div>
      )}
    </CommandForm>
  );
}
