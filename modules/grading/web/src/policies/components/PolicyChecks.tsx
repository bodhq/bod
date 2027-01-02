import type { ConstraintCreate, PolicyDraftRead } from "@bod/api-client";

import { zCheckGrade, zConstraintCreate } from "@bod/api-client/zod.gen";
import {
  Button,
  CommandForm,
  DetailSection,
  FormGrid,
  Select,
  Stack,
  Textarea,
  useDomainCommand,
  useTranslation,
} from "@bod/core";
import { useState } from "react";

import { GradeWeight, standardScale, weightValue } from "../../assessments/components/GradeWeight";
import { PolicyResult, usePolicyCheck } from "./PolicyReview";

const scaleBounds = zCheckGrade.shape.scale.toJSONSchema();

export function PolicyChecks({ policy }: { policy: PolicyDraftRead }) {
  return <DraftChecks key={JSON.stringify([policy.id, policy.revision])} policy={policy} />;
}

function DraftChecks({ policy }: { policy: PolicyDraftRead }) {
  const { t } = useTranslation("grading");
  const [adding, setAdding] = useState(false);
  const [values, set] = useState({ weight: "1", scale: standardScale.join("\n") });
  const check = usePolicyCheck();
  const scale = values.scale
    .split("\n")
    .map((value) => value.trim())
    .filter(Boolean);
  const weight = weightValue(values.weight);
  const valid =
    !!weight &&
    zCheckGrade.shape.scale.safeParse(scale).success &&
    new Set(scale).size === scale.length;
  return (
    <DetailSection title={t("policyChecks")}>
      <Stack>
        <p>{t("policyDraftHint")}</p>
        <div className="page-actions">
          <Button variant="secondary" onClick={() => setAdding(true)}>
            {t("addPolicyConstraint")}
          </Button>
        </div>
        <form
          className="ui-stack"
          onSubmit={(event) => {
            event.preventDefault();
            if (!check.isPending && valid) check.mutate({ id: policy.id, body: { weight, scale } });
          }}
        >
          <GradeWeight
            value={values.weight}
            onChange={(weight) => {
              set({ ...values, weight });
              check.reset();
            }}
          />
          <Textarea
            label={t("assessmentScale")}
            value={values.scale}
            required
            onChange={(event) => {
              set({ ...values, scale: event.target.value });
              check.reset();
            }}
          />
          {weight && !valid && (
            <p role="alert">
              {t("scaleDuplicate", {
                min: scaleBounds.minItems ?? 0,
                max: scaleBounds.maxItems ?? "∞",
              })}
            </p>
          )}
          <div className="page-actions">
            <Button type="submit" variant="secondary" disabled={!valid} isLoading={check.isPending}>
              {t("checkPolicyGrade")}
            </Button>
          </div>
        </form>
        <PolicyResult check={check} />
        {adding && (
          <ConstraintForm
            policy={policy}
            onClose={() => {
              setAdding(false);
              check.reset();
            }}
          />
        )}
      </Stack>
    </DetailSection>
  );
}

function ConstraintForm({ policy, onClose }: { policy: PolicyDraftRead; onClose: () => void }) {
  const { t } = useTranslation("grading");
  const command = useDomainCommand("grading");
  const [v, set] = useState({
    min: "1",
    max: "10",
    scale: standardScale.join("\n"),
    severity: "warning" as ConstraintCreate["severity"],
  });
  const scale = [
    ...new Set(
      v.scale
        .split("\n")
        .map((value) => value.trim())
        .filter(Boolean),
    ),
  ];
  return (
    <CommandForm
      title={t("addPolicyConstraint")}
      presentation="dialog"
      values={v}
      onClose={onClose}
      disabled={
        !weightValue(v.min) ||
        !weightValue(v.max) ||
        Number(weightValue(v.max)) < Number(weightValue(v.min)) ||
        !zConstraintCreate.shape.allowed_values.safeParse(scale).success
      }
      onSubmit={() =>
        command.mutateAsync({
          path: `/api/v1/grading/policy-drafts/${policy.id}/constraints`,
          body: {
            min_weight: weightValue(v.min),
            max_weight: weightValue(v.max),
            allowed_values: scale,
            severity: v.severity,
          },
        })
      }
    >
      <FormGrid>
        <GradeWeight label={t("minWeight")} value={v.min} onChange={(min) => set({ ...v, min })} />
        <GradeWeight label={t("maxWeight")} value={v.max} onChange={(max) => set({ ...v, max })} />
      </FormGrid>
      <Textarea
        label={t("assessmentScale")}
        required
        value={v.scale}
        onChange={(event) => set({ ...v, scale: event.target.value })}
      />
      <Select
        label={t("severity")}
        value={v.severity}
        onValueChange={(severity) => {
          if (severity === "warning" || severity === "error" || severity === "human_review")
            set({ ...v, severity });
        }}
      >
        <option value="warning">{t("warning")}</option>
        <option value="error">{t("error")}</option>
        <option value="human_review">{t("human_review")}</option>
      </Select>
      <p>{t("policyDraftHint")}</p>
    </CommandForm>
  );
}
