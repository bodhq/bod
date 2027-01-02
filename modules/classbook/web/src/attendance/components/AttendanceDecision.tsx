import type { AttendanceResolutionBatch } from "@bod/api-client/types.gen";
import type { useAttendanceResolution } from "../hooks/useAttendanceResolution";

import { zAttendanceResolutionBatch } from "@bod/api-client/zod.gen";
import {
  ChoiceGroup,
  DetailSection,
  ErrorState,
  FormActions,
  NavigationButton,
  Stack,
  Textarea,
  useTranslation,
  ValueText,
} from "@bod/core";

import { lessonLimits } from "../lesson-selection";

export function AttendanceDecision({
  model,
  busy,
}: {
  model: ReturnType<typeof useAttendanceResolution>;
  busy: boolean;
}) {
  const { t } = useTranslation("classbook");
  const {
    resolution,
    setResolution,
    reason,
    setReason,
    invalid,
    mutation,
    submit,
    dirty,
    chosen,
    setSelection,
  } = model;
  const labels = {
    excused: t("review.markExcused"),
    unexcused: t("review.markUnexcused"),
    unresolved: t("review.markUnresolved"),
  };
  return (
    <Stack spacing="compact">
      {model.canDecide && !model.uncertain && (
        <DetailSection title={t("review.resolution")}>
          <ChoiceGroup
            label={t("review.resolution")}
            value={resolution}
            onChange={(value) => setResolution(value as AttendanceResolutionBatch["resolution"])}
            disabled={model.locked}
            options={[
              { value: "excused", label: t("attendance.excused") },
              { value: "unexcused", label: t("attendance.unexcused") },
              { value: "unresolved", label: t("review.reopen") },
            ]}
          />
          <Textarea
            rows={2}
            label={t("review.reason")}
            description={t("review.reasonDescription")}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            disabled={model.locked}
            maxLength={zAttendanceResolutionBatch.shape.reason.maxLength ?? undefined}
            required
          />
          {resolution === "unexcused" && <p>{t("deadline.unexcusedHint")}</p>}
        </DetailSection>
      )}
      {!model.canDecide && !model.uncertain && <p>{t("deadline.readOnly")}</p>}
      {invalid && !model.uncertain && (
        <ErrorState
          title={t("excuses.selectionChanged")}
          message={t("review.selectionChanged")}
          action={
            <NavigationButton size="default" onClick={() => setSelection([])}>
              {t("excuses.clearHours")}
            </NavigationButton>
          }
        />
      )}
      {model.uncertain && <p role="alert">{t("deadline.uncertain")}</p>}
      {model.verification.error && <ErrorState error={model.verification.error} />}
      {mutation.isError && !model.uncertain && (
        <ErrorState title={t("excuses.saveError")} error={mutation.error} />
      )}

      <FormActions
        status={
          model.canDecide && (
            <ValueText>
              {t("review.selected", {
                count: model.uncertain ? (mutation.variables?.records.length ?? 0) : chosen.length,
              })}
            </ValueText>
          )
        }
        onCancel={() => model.close()}
        cancelLabel={model.uncertain ? t("copy.close") : undefined}
        onSubmit={submit}
        submitLabel={model.uncertain ? t("excuseCommand.verify") : labels[resolution]}
        submitTone={reason.trim() && resolution === "unexcused" ? "danger" : undefined}
        disabled={
          !model.uncertain &&
          (!chosen.length ||
            !reason.trim() ||
            chosen.length > lessonLimits.resolution ||
            busy ||
            invalid)
        }
        pending={model.pending}
        dirty={dirty && !model.uncertain}
      />
    </Stack>
  );
}
