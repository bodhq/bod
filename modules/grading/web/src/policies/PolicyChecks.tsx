import type { ConstraintCreate, DraftCheck, PolicyDraftRead } from "@bod/api-client";

import {
  Button,
  CommandForm,
  DetailSection,
  ErrorState,
  Input,
  request,
  Select,
  Textarea,
  useDomainCommand,
  useTranslation,
} from "@bod/core";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
export function PolicyChecks({ policy }: { policy: PolicyDraftRead }) {
  const { t } = useTranslation("grading");
  const [adding, setAdding] = useState(false);
  const [values, set] = useState({ weight: "1", scale: "1\n2\n3\n4\n5" });
  const check = useMutation({
    mutationFn: () =>
      request<DraftCheck>("POST", `/api/v1/grading/policy-drafts/${policy.id}/check-grade`, {
        body: {
          weight: values.weight,
          scale: values.scale
            .split("\n")
            .map((value) => value.trim())
            .filter(Boolean),
        },
      }),
  });
  return (
    <DetailSection title={t("policyChecks")}>
      <div className="ui-stack">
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
            if (!check.isPending && Number(values.weight) > 0) check.mutate();
          }}
        >
          <Input
            label={t("weight")}
            type="number"
            min="0.0001"
            step="0.0001"
            required
            value={values.weight}
            onChange={(event) => {
              set({ ...values, weight: event.target.value });
              check.reset();
            }}
          />
          <Textarea
            label={t("assessmentScale")}
            value={values.scale}
            required
            maxLength={2000}
            onChange={(event) => {
              set({ ...values, scale: event.target.value });
              check.reset();
            }}
          />
          <div className="page-actions">
            <Button type="submit" variant="secondary" isLoading={check.isPending}>
              {t("checkPolicyGrade")}
            </Button>
          </div>
        </form>
        {check.isError && <ErrorState error={check.error} />}
        {check.data &&
          (check.data.findings.length ? (
            <ul>
              {check.data.findings.map((finding) => (
                <li key={`${finding.code}:${finding.field}:${finding.value}`}>
                  <strong>{t(finding.severity)}</strong>
                  {": "}
                  {t(finding.code)}
                  {finding.value && <p>{finding.value}</p>}
                </li>
              ))}
            </ul>
          ) : (
            <p>{t("policyNoFindings")}</p>
          ))}
        {adding && (
          <ConstraintForm
            policy={policy}
            onClose={() => {
              setAdding(false);
              check.reset();
            }}
          />
        )}
      </div>
    </DetailSection>
  );
}
function ConstraintForm({ policy, onClose }: { policy: PolicyDraftRead; onClose: () => void }) {
  const { t } = useTranslation("grading");
  const command = useDomainCommand("grading");
  const [v, set] = useState({
    min: "1",
    max: "10",
    scale: "1\n2\n3\n4\n5",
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
        !(Number(v.min) > 0) || Number(v.max) < Number(v.min) || !scale.length || scale.length > 100
      }
      onSubmit={() =>
        command.mutateAsync({
          path: `/api/v1/grading/policy-drafts/${policy.id}/constraints`,
          body: {
            min_weight: v.min,
            max_weight: v.max,
            allowed_values: scale,
            severity: v.severity,
          },
        })
      }
    >
      <div className="ui-form-grid">
        <Input
          label={t("minWeight")}
          type="number"
          min="0.0001"
          step="0.0001"
          value={v.min}
          required
          onChange={(event) => set({ ...v, min: event.target.value })}
        />
        <Input
          label={t("maxWeight")}
          type="number"
          min="0.0001"
          step="0.0001"
          value={v.max}
          required
          onChange={(event) => set({ ...v, max: event.target.value })}
        />
      </div>
      <Textarea
        label={t("assessmentScale")}
        required
        maxLength={10000}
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
