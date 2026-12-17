import type { GradeRead, RetakePlanCreate, RetakePlanRead } from "@bod/api-client";

import {
  listRetakePlansApiV1GradingRetakePlansGet,
  retakeImpactApiV1GradingRetakePlansPlanIdImpactGet,
} from "@bod/api-client/sdk.gen";
import {
  apiClient,
  apiData,
  Button,
  ChoiceGroup,
  CommandForm,
  collectPages,
  DatePicker,
  DateText,
  DetailList,
  DetailSection,
  dateLabel,
  ErrorState,
  LoadingState,
  Pagination,
  RecordRow,
  Select,
  Textarea,
  useDomainCommand,
  usePagedCollection,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

const path = "/api/v1/grading/retake-plans";
export function Retakes({ grade }: { grade: GradeRead }) {
  const { t } = useTranslation("grading");
  const list = useQuery({
    queryKey: ["grading", "retake-plans", grade.student_id],
    queryFn: ({ signal }) =>
      collectPages(
        async (offset, limit) =>
          apiData(
            await listRetakePlansApiV1GradingRetakePlansGet({
              client: apiClient,
              signal,
              query: { student_id: grade.student_id, offset, limit },
            }),
          ),
        signal,
      ),
  });
  const [creating, setCreating] = useState(false);
  const [selected, setSelected] = useState<RetakePlanRead | null>(null);
  const plans =
    list.data?.filter(
      (plan) => plan.original_grade_id === grade.id || plan.retake_grade_id === grade.id,
    ) ?? [];
  if (grade.status !== "published" && list.isSuccess && !plans.length) return null;
  return (
    <DetailSection title={t("retakes")}>
      {creating ? (
        <RetakeForm grade={grade} onClose={() => setCreating(false)} />
      ) : selected ? (
        <RetakeDecision
          plan={list.data?.find((plan) => plan.id === selected.id) ?? selected}
          onClose={() => setSelected(null)}
        />
      ) : (
        <div className="ui-stack">
          {grade.status === "published" &&
            !plans.some(
              (plan) =>
                plan.original_grade_id === grade.id &&
                plan.status === "applied" &&
                plan.mode === "replace",
            ) && (
              <div className="page-actions">
                <Button variant="secondary" onClick={() => setCreating(true)}>
                  {t("newRetake")}
                </Button>
              </div>
            )}
          {list.isPending ? (
            <LoadingState layout="inline" />
          ) : list.isError ? (
            <ErrorState error={list.error} onRetry={list.refetch} />
          ) : !plans.length ? (
            <small className="grading-caption">{t("noRetakes")}</small>
          ) : (
            <ul className="ui-plain-list">
              {plans.map((plan) => (
                <RecordRow
                  key={plan.id}
                  title={t(plan.mode)}
                  actions={
                    plan.status === "draft" && (
                      <Button variant="secondary" onClick={() => setSelected(plan)}>
                        {t("reviewRetake")}
                      </Button>
                    )
                  }
                >
                  <p>
                    {t(
                      plan.status === "applied"
                        ? "retakeApplied"
                        : plan.status === "cancelled"
                          ? "cancelled"
                          : "draft",
                    )}
                  </p>
                  {plan.scheduled_on && <DateText value={plan.scheduled_on} />}
                  <p>{plan.reason}</p>
                </RecordRow>
              ))}
            </ul>
          )}
        </div>
      )}
    </DetailSection>
  );
}
function RetakeForm({ grade, onClose }: { grade: GradeRead; onClose: () => void }) {
  const { t } = useTranslation("grading");
  const candidates = usePagedCollection<GradeRead>("grading", "/api/v1/grading/grades", {
    student_id: grade.student_id,
    subject_id: grade.subject_id,
    group_id: grade.group_id,
    period_from: grade.period_from,
    period_to: grade.period_to,
    status: "draft",
  });
  const command = useDomainCommand("grading");
  const [values, set] = useState({
    target: "",
    mode: "replace" as "replace" | "include_both",
    date: "",
    reason: "",
  });
  const replacement = candidates.data?.find((row) => row.id === values.target);
  return (
    <CommandForm
      title={t("newRetake")}
      presentation="dialog"
      values={values}
      onClose={onClose}
      disabled={!replacement || !values.reason.trim()}
      onSubmit={() => {
        const body: Omit<RetakePlanCreate, "command_id"> = {
          original_grade_id: grade.id,
          original_revision: grade.revision,
          retake_grade_id: replacement?.id ?? "",
          retake_revision: replacement?.revision ?? "",
          mode: values.mode,
          reason: values.reason,
          scheduled_on: values.date || null,
        };
        return command.mutateAsync({ path, body });
      }}
    >
      <p>{t("retakeDraftHint")}</p>
      {candidates.isPending ? (
        <LoadingState />
      ) : candidates.isError ? (
        <ErrorState error={candidates.error} onRetry={candidates.refetch} />
      ) : (
        <>
          <Select
            label={t("retakeGrade")}
            searchable
            value={values.target}
            onValueChange={(target) => set({ ...values, target })}
          >
            <option value="">{t("chooseRetakeGrade")}</option>
            {candidates.data
              ?.filter((row) => row.group_id === grade.group_id)
              .map((row) => (
                <option key={row.id} value={row.id}>
                  {[row.value, dateLabel(row.graded_on), row.assessment_title]
                    .filter(Boolean)
                    .join(", ")}
                </option>
              ))}
          </Select>
          <Pagination
            offset={candidates.offset}
            count={candidates.data?.length ?? 0}
            pending={candidates.isFetching}
            onChange={(offset) => {
              set({ ...values, target: "" });
              candidates.setOffset(offset);
            }}
          />
        </>
      )}
      <ChoiceGroup
        label={t("retakeMode")}
        showLabel
        value={values.mode}
        onChange={(mode) => set({ ...values, mode })}
        options={[
          { value: "replace", label: t("replace") },
          { value: "include_both", label: t("include_both") },
        ]}
      />
      <DatePicker
        label={t("retakeDate")}
        value={values.date}
        onChange={(date) => set({ ...values, date })}
      />
      <Textarea
        label={t("reason")}
        value={values.reason}
        required
        maxLength={1000}
        onChange={(event) => set({ ...values, reason: event.target.value })}
      />
    </CommandForm>
  );
}
function RetakeDecision({ plan, onClose }: { plan: RetakePlanRead; onClose: () => void }) {
  const { t, i18n } = useTranslation("grading");
  const average = (value: number | string | null | undefined) =>
    value == null
      ? t("averageNotAvailable")
      : new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 2 }).format(Number(value));
  const impact = useQuery({
    queryKey: ["grading", "retake-impact", plan.id, plan.revision],
    enabled: plan.status === "draft",
    queryFn: ({ signal }) =>
      retakeImpactApiV1GradingRetakePlansPlanIdImpactGet({
        client: apiClient,
        signal,
        path: { plan_id: plan.id },
      }).then((result) => apiData(result)),
  });
  const command = useDomainCommand("grading");
  const [cancel, setCancel] = useState(false);
  const [reason, setReason] = useState("");
  return (
    <CommandForm
      title={t(cancel ? "cancelRetake" : "reviewRetake")}
      presentation="dialog"
      values={{ cancel, reason }}
      onClose={onClose}
      submitTone={cancel ? "danger" : undefined}
      submitLabel={t(cancel ? "cancelRetake" : "applyRetake")}
      disabled={
        cancel ? !reason.trim() : !impact.isSuccess || impact.isFetching || plan.status !== "draft"
      }
      onSubmit={() =>
        command.mutateAsync({
          path: `${path}/${plan.id}/${cancel ? "cancel" : "apply"}`,
          body: cancel
            ? { expected_revision: plan.revision, reason }
            : {
                expected_revision: plan.revision,
                original_revision: impact.data?.original_revision,
                retake_revision: impact.data?.retake_revision,
              },
        })
      }
    >
      {cancel ? (
        <Textarea
          label={t("reason")}
          value={reason}
          required
          maxLength={1000}
          onChange={(event) => setReason(event.target.value)}
        />
      ) : (
        <>
          {impact.isPending ? (
            <LoadingState />
          ) : impact.isError ? (
            <ErrorState error={impact.error} onRetry={impact.refetch} />
          ) : (
            impact.data && (
              <DetailList
                items={[
                  {
                    key: "before",
                    label: t("averageBefore"),
                    value: average(impact.data.average_before),
                  },
                  {
                    key: "after",
                    label: t("averageAfter"),
                    value: average(impact.data.average_after),
                  },
                ]}
              />
            )
          )}
          {impact.data?.scope === "own" && <p>{t("retakeOwn")}</p>}
          <p>{t("retakeApplyHint")}</p>
          <Button variant="secondary" tone="danger" onClick={() => setCancel(true)}>
            {t("cancelRetake")}
          </Button>
        </>
      )}
    </CommandForm>
  );
}
