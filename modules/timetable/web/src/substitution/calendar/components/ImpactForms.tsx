import type { ApplyTeachingImpact, EventRead, TeachingImpactDecision } from "@bod/api-client";

import {
  Button,
  CommandForm,
  DateText,
  ErrorState,
  IntervalText,
  MoreRows,
  RecordRow,
  SupportingText,
  Textarea,
  useTranslation,
  ValueText,
} from "@bod/core";
import { useState } from "react";

import {
  impactLimits,
  impactReason,
  matchesEvent,
  matchesSelection,
  useEventImpactActions,
  useSelectionPreview,
} from "../api";

export type ImpactSelection = Omit<ApplyTeachingImpact, "command_id" | "reason">;

export interface SelectedImpactSummary {
  key: string;
  title: string;
  startsAt: string;
  endsAt: string;
}

export function ApplyImpactForm({
  event,
  selection,
  current,
  items,
  onClose,
  onSaved,
}: {
  event: EventRead;
  selection: ImpactSelection;
  current: boolean;
  items: SelectedImpactSummary[];
  onClose: () => void;
  onSaved: (result: TeachingImpactDecision) => void;
}) {
  const { t } = useTranslation("timetable");
  const actions = useEventImpactActions();
  const [reason, setReason] = useState("");
  const [offset, setOffset] = useState(0);
  const review = useSelectionPreview(event.id);
  const checked = review.data;
  const revision =
    current &&
    checked?.selection_checked &&
    checked.confirmation_available &&
    matchesEvent(event, checked) &&
    matchesSelection(checked, selection) &&
    !checked.confirmation_blockers?.length &&
    review.variables?.reason === reason.trim()
      ? checked.selection_revision
      : null;
  return (
    <CommandForm
      presentation="dialog"
      recoverable
      title={t("eventImpact.confirm")}
      values={reason}
      onClose={onClose}
      onSaved={(result) => onSaved(result as TeachingImpactDecision)}
      submitLabel={t("eventImpact.cancelSelected")}
      submitTone="warning"
      disabled={!revision}
      onSubmit={async () => {
        if (!revision) throw new Error(t("eventImpact.invalidSelection"));
        try {
          return await actions.apply(event.id, {
            ...selection,
            reason: reason.trim(),
            expected_selection_revision: revision,
          });
        } catch (error) {
          review.reset();
          throw error;
        }
      }}
    >
      <p>
        {event.title}
        {", "}
        <IntervalText
          start={event.starts_at}
          end={event.ends_at}
          allDayLabel={event.all_day ? t("eventImpact.allDay") : undefined}
        />
      </p>
      <p>
        {t("eventImpact.confirmHint", {
          count: (selection.lessons?.length ?? 0) + (selection.extra_lesson_ids?.length ?? 0),
        })}
      </p>
      <p>{t("eventImpact.permanentUnaffected")}</p>
      <ul className="ui-plain-list">
        {items.slice(0, offset + impactLimits.preview).map((row) => (
          <RecordRow key={row.key} title={row.title}>
            <p>
              <IntervalText start={row.startsAt} end={row.endsAt} />
            </p>
          </RecordRow>
        ))}
      </ul>
      <MoreRows
        offset={offset}
        pageSize={impactLimits.preview}
        total={items.length}
        onChange={setOffset}
      />
      <Textarea
        required
        maxLength={impactLimits.reason}
        label={t("eventImpact.reason")}
        value={reason}
        onChange={(e) => {
          review.reset();
          setReason(e.target.value);
        }}
      />
      {review.isError && <ErrorState error={review.error} />}
      {checked && (
        <ValueText tone={revision ? "success" : "warning"}>
          {t(
            revision
              ? "eventImpact.verified"
              : (impactReason(checked.confirmation_blockers?.[0]) ??
                  "eventImpact.invalidSelection"),
          )}
        </ValueText>
      )}
      {!current && <p role="alert">{t("eventImpact.stale")}</p>}
      {current && !revision && (
        <div className="page-actions">
          <Button
            type="button"
            disabled={!reason.trim() || review.isPending}
            onClick={() => review.mutate({ ...selection, reason: reason.trim() })}
          >
            {t("eventImpact.check")}
          </Button>
        </div>
      )}
    </CommandForm>
  );
}

export function RevertImpactForm({
  event,
  decision,
  onClose,
}: {
  event: string;
  decision: TeachingImpactDecision;
  onClose: () => void;
}) {
  const { t } = useTranslation("timetable");
  const actions = useEventImpactActions();
  const [reason, setReason] = useState("");
  return (
    <CommandForm
      presentation="dialog"
      recoverable
      title={t("eventImpact.revert")}
      values={reason}
      onClose={onClose}
      disabled={!reason.trim()}
      onSubmit={() => actions.revert(event, decision, { reason: reason.trim() })}
    >
      <p>
        <DateText value={decision.created_at} includeTime />
      </p>
      <p>{decision.reason}</p>
      <SupportingText>{t("eventImpact.revertHint")}</SupportingText>
      <Textarea
        required
        maxLength={impactLimits.revert}
        label={t("eventImpact.reason")}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
      />
    </CommandForm>
  );
}
