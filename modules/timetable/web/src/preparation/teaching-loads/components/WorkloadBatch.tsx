import type { WorkloadRow } from "@bod/api-client";
import type { Row } from "@bod/core";
import type { useTeachingLoadDrafts } from "../hooks/useTeachingLoadDrafts";

import { zTeachingAssignmentsCreate, zWorkloads } from "@bod/api-client/zod.gen";
import {
  Button,
  Checkbox,
  CommandForm,
  ErrorState,
  FormGrid,
  Input,
  LoadingState,
  MoreRows,
  RecordRow,
  requireValue,
  SelectionPicker,
  Stack,
  SupportingText,
  useTranslation,
  ValueText,
} from "@bod/core";
import { useEffect, useRef, useState } from "react";

import { findingTitleKey, isPreferenceFinding } from "../../../planning/analysis/findings";
import { useWorkloadBatch } from "../api";

const assignmentLimit = requireValue(zWorkloads.shape.changes.toJSONSchema().maxItems);

type Props = {
  drafts?: ReturnType<typeof useTeachingLoadDrafts>;
  plan: string;
  assignments: Row[];
  weeks: Row[];
  loads: Row[];
  title: (row: Row) => string;
};

export function WorkloadBatch({
  drafts,
  plan,
  assignments,
  weeks,
  loads,
  title,
  close,
}: Props & { close: () => void }) {
  const { t } = useTranslation("timetable");
  const [selection, select] = useState<string[]>([]);
  const edited = Object.values(drafts?.drafts ?? {});
  const ids = drafts ? [...new Set(edited.map((item) => item.assignment))] : selection;
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const { preview, apply } = useWorkloadBatch(plan);
  const periods = Object.fromEntries(
    Object.entries(inputs)
      .filter(([, v]) => v.trim())
      .map(([key, v]) => [key, Number(v)]),
  );
  const existing = new Map(
    loads.map((load) => [
      `${load.teaching_assignment_id}/${load.cycle_week_id}`,
      Number(load.periods),
    ]),
  );
  const byId = new Map(assignments.map((row) => [String(row.id), row]));
  const changes: WorkloadRow[] = [];
  const weekIds = new Set(weeks.map((week) => String(week.id)));
  let valid = !!ids.length && ids.length <= assignmentLimit;
  for (const id of ids) {
    const values = drafts
      ? Object.fromEntries(
          edited
            .filter((item) => item.assignment === id)
            .map((item) => [item.week, item.value.trim() ? Number(item.value) : NaN]),
        )
      : periods;
    if (
      !Object.keys(values).length ||
      Object.entries(values).some(
        ([week, count]) => !weekIds.has(week) || !Number.isSafeInteger(count) || count < 0,
      )
    )
      valid = false;
    const parsed = zTeachingAssignmentsCreate.safeParse(byId.get(id));
    if (!parsed.success || parsed.data.teaching_plan_id !== plan) {
      valid = false;
      continue;
    }
    if (Object.entries(values).some(([week, count]) => existing.get(`${id}/${week}`) !== count))
      changes.push({ assignment_id: id, assignment: parsed.data, periods: values });
  }
  const body = { changes };
  const result =
    preview.isSuccess && valid && JSON.stringify(preview.variables) === JSON.stringify(body)
      ? preview.data
      : undefined;
  const blocked = result?.blocked_row ? changes[result.blocked_row - 1] : undefined;
  const findings = [
    { label: t("workload.errors"), tone: "danger", items: new Set<string>() },
    { label: t("workload.warnings"), tone: "warning", items: new Set<string>() },
    { label: t("analysis.preferenceFinding"), tone: "neutral", items: new Set<string>() },
  ] as const;
  const [errors, warnings, preferences] = findings;
  for (const issue of result?.issues ?? []) {
    const category =
      issue.severity === "error" ? errors : isPreferenceFinding(issue) ? preferences : warnings;
    category.items.add(t(findingTitleKey(issue)));
  }
  const needsReview = !!(errors.items.size || warnings.items.size);
  const [offset, setOffset] = useState(0);
  const [ack, setAck] = useState(false);
  const conflicts = edited.filter((item) => {
    const saved = String(existing.get(`${item.assignment}/${item.week}`) ?? "");
    return saved !== item.original && saved !== item.value;
  });
  const [accepted, setAccepted] = useState(false);
  const comparison = (
    <ul className="ui-plain-list">
      {changes.slice(0, offset + 12).map((change) => {
        const id = change.assignment_id ?? "";
        const updated = change.periods ?? {};
        return (
          <RecordRow key={id} title={title(byId.get(id) ?? {})}>
            {weeks
              .filter(
                (week) =>
                  String(week.id) in updated &&
                  existing.get(`${id}/${week.id}`) !== updated[String(week.id)],
              )
              .map((week) => (
                <p key={String(week.id)}>
                  {t("workload.delta", {
                    week: String(week.code),
                    before: existing.get(`${id}/${week.id}`) ?? t("workload.empty"),
                    after: updated[String(week.id)] ?? 0,
                  })}
                </p>
              ))}
          </RecordRow>
        );
      })}
    </ul>
  );
  const changesList = (
    <>
      {comparison}
      <MoreRows offset={offset} total={changes.length} pageSize={12} onChange={setOffset} />
    </>
  );
  const reset = () => {
    preview.reset();
    setAck(false);
  };
  const review = () => {
    setOffset(0);
    setAck(false);
    setAccepted(false);
    preview.mutate(body);
  };
  const initial = useRef(drafts && valid && changes.length ? body : null);
  useEffect(() => {
    if (!initial.current) return;
    preview.mutate(initial.current);
    initial.current = null;
  }, [preview.mutate]);
  const comparisonPage = !valid ? (
    <p role="alert">{t("loads.invalidDraft")}</p>
  ) : !changes.length ? (
    <p>{t("workload.same")}</p>
  ) : (
    <>
      {preview.isPending && <LoadingState layout="detail" />}
      {preview.error && <ErrorState error={preview.error} onRetry={() => preview.mutate(body)} />}
      {!preview.isPending && !preview.error && !result && !initial.current && (
        <Stack>
          <p role="alert">{t("loads.recheck")}</p>
          <Button type="button" onClick={review}>
            {t("loads.retryPreview")}
          </Button>
        </Stack>
      )}
      {result && (
        <>
          {!result.confirmation_available && (
            <p role="alert">
              {t("workload.blocked", {
                name: blocked?.assignment_id
                  ? title(byId.get(blocked.assignment_id) ?? {})
                  : t("loads.title"),
              })}
            </p>
          )}
          {changesList}
          {!!conflicts.length && (
            <Checkbox
              label={t("loads.changedConfirm")}
              checked={accepted}
              onChange={(event) => setAccepted(event.target.checked)}
            />
          )}
          {!!result.issues.length && (
            <>
              <p>{t("workload.risks")}</p>
              {findings.map(
                ({ label, tone, items }) =>
                  items.size > 0 && (
                    <div key={label} className="ui-stack" data-compact="true">
                      <ValueText tone={tone}>
                        <strong>{label}</strong>
                      </ValueText>
                      <p>{[...items].join(", ")}</p>
                    </div>
                  ),
              )}
              {needsReview && result.confirmation_available && (
                <Checkbox
                  label={t("workload.ack")}
                  checked={ack}
                  onChange={(event) => setAck(event.target.checked)}
                />
              )}
            </>
          )}
        </>
      )}
    </>
  );
  return (
    <CommandForm
      size="workspace"
      key={drafts ? preview.submittedAt : undefined}
      title={t(drafts ? "workload.preview" : "workload.batch")}
      recoverable
      values={{ ids, inputs }}
      onClose={close}
      disabled={
        !result?.confirmation_available ||
        !changes.length ||
        (needsReview && !ack) ||
        (!!conflicts.length && !accepted)
      }
      onSaved={() => {
        if (drafts) drafts.clear(drafts.drafts);
        close();
      }}
      onSubmit={async () => {
        try {
          await apply({ ...body, expected_revision: result?.preview_revision ?? "" });
        } catch (error) {
          if (error instanceof Error && "reason" in error && error.reason === "stale_revision") {
            reset();
          }
          throw error;
        }
      }}
      submitLabel={t("workload.save", { count: drafts ? edited.length : changes.length })}
      steps={
        drafts
          ? undefined
          : [
              {
                title: t("workload.select"),
                complete: !!ids.length && ids.every((id) => byId.has(id)),
                content: (
                  <SelectionPicker
                    bulk
                    limit={assignmentLimit}
                    label={t("loads.title")}
                    value={ids}
                    onChange={(value: string[]) => {
                      reset();
                      select(value);
                    }}
                    options={assignments.map((row) => ({
                      value: String(row.id),
                      label: title(row),
                    }))}
                  />
                ),
              },
              {
                title: t("workload.periods"),
                complete: valid && !!changes.length,
                content: (
                  <>
                    <strong>
                      {ids.length === 1
                        ? title(byId.get(ids[0] ?? "") ?? {})
                        : t("workload.selected", { count: ids.length })}
                    </strong>
                    <SupportingText>{t("workload.hint")}</SupportingText>
                    <FormGrid>
                      {weeks.map((week) => {
                        const id = String(week.id);
                        return (
                          <Input
                            type="number"
                            key={id}
                            min={0}
                            step={1}
                            label={t("loads.week", { code: String(week.code) })}
                            value={inputs[id] ?? ""}
                            onChange={(event) => {
                              reset();
                              setInputs({ ...inputs, [id]: event.target.value });
                            }}
                          />
                        );
                      })}
                    </FormGrid>
                    {!ids.length && <p role="status">{t("workload.needSelection")}</p>}
                    {valid && !changes.length && <p>{t("workload.same")}</p>}
                  </>
                ),
              },
              {
                title: t("workload.preview"),
                complete: !!result?.confirmation_available,
                onEnter: review,
                content: comparisonPage,
              },
            ]
      }
    >
      {drafts && comparisonPage}
    </CommandForm>
  );
}
