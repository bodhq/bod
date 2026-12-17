import type { WorkloadRow } from "@bod/api-client";
import type { Row } from "@bod/core";

import { zTeachingAssignmentsCreate } from "@bod/api-client/zod.gen";
import {
  Checkbox,
  CommandForm,
  ErrorState,
  Input,
  LoadingState,
  Pagination,
  RecordRow,
  SelectionPicker,
  useTranslation,
  ValueText,
} from "@bod/core";
import { useState } from "react";

import { findingTitleKey, isPreferenceFinding } from "../../../planning/analysis/findings";
import { useWorkloadBatch } from "../api";

type Props = {
  plan: string;
  assignments: Row[];
  weeks: Row[];
  loads: Row[];
  title: (row: Row) => string;
};

export function WorkloadBatch({
  plan,
  assignments,
  weeks,
  loads,
  title,
  close,
}: Props & { close: () => void }) {
  const { t } = useTranslation("timetable");
  const [ids, select] = useState<string[]>([]);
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
  let valid =
    !!ids.length &&
    Object.keys(periods).length > 0 &&
    Object.values(periods).every((v) => Number.isSafeInteger(v) && v >= 0);
  for (const id of ids) {
    const parsed = zTeachingAssignmentsCreate.safeParse(byId.get(id));
    if (!parsed.success || parsed.data.teaching_plan_id !== plan) {
      valid = false;
      continue;
    }
    if (Object.entries(periods).some(([week, count]) => existing.get(`${id}/${week}`) !== count))
      changes.push({ assignment_id: id, assignment: parsed.data, periods });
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
  const affected = weeks.filter((week) => String(week.id) in periods);
  const reset = () => {
    preview.reset();
    setAck(false);
  };
  return (
    <CommandForm
      title={t("workload.batch")}
      recoverable
      values={{ ids, inputs }}
      onClose={close}
      disabled={!result?.confirmation_available || !changes.length || (needsReview && !ack)}
      onSubmit={() => apply({ ...body, expected_revision: result?.preview_revision ?? "" })}
      submitLabel={t("workload.save", { count: changes.length })}
      steps={[
        {
          title: t("workload.select"),
          complete: !!ids.length && ids.every((id) => byId.has(id)),
          content: (
            <SelectionPicker
              bulk
              limit={500}
              label={t("loads.title")}
              value={ids}
              onChange={(value) => {
                reset();
                select(value);
              }}
              options={assignments.map((row) => ({ value: String(row.id), label: title(row) }))}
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
              <p>{t("workload.hint")}</p>
              <div className="ui-form-grid">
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
              </div>
              {!ids.length && <p role="status">{t("workload.needSelection")}</p>}
              {valid && !changes.length && <p>{t("workload.same")}</p>}
            </>
          ),
        },
        {
          title: t("workload.preview"),
          complete: !!result?.confirmation_available,
          onEnter: () => {
            setOffset(0);
            setAck(false);
            preview.mutate(body);
          },
          content: (
            <>
              {preview.isPending && <LoadingState layout="detail" />}
              {preview.error && (
                <ErrorState error={preview.error} onRetry={() => preview.mutate(body)} />
              )}
              {!preview.isPending && !preview.error && !result && (
                <p role="alert">{t("workload.stale")}</p>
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
                  <ul className="ui-plain-list">
                    {changes.slice(offset, offset + 12).map((change) => {
                      const id = change.assignment_id ?? "";
                      return (
                        <RecordRow key={id} title={title(byId.get(id) ?? {})}>
                          {affected
                            .filter(
                              (week) =>
                                existing.get(`${id}/${week.id}`) !== periods[String(week.id)],
                            )
                            .map((week) => (
                              <p key={String(week.id)}>
                                {t("workload.delta", {
                                  week: String(week.code),
                                  before: existing.get(`${id}/${week.id}`) ?? t("workload.empty"),
                                  after: periods[String(week.id)] ?? 0,
                                })}
                              </p>
                            ))}
                        </RecordRow>
                      );
                    })}
                  </ul>
                  <Pagination
                    offset={offset}
                    count={changes.slice(offset, offset + 12).length}
                    total={changes.length}
                    pageSize={12}
                    onChange={setOffset}
                  />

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
          ),
        },
      ]}
    />
  );
}
