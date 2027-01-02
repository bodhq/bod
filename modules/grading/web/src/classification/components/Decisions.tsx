import type {
  ClassificationIntent,
  ClassificationRead,
  ClassificationScope,
  ClassificationSummary,
} from "@bod/api-client";

import { zClassificationIntent } from "@bod/api-client/zod.gen";
import {
  Button,
  CommandForm,
  DateText,
  DetailList,
  DetailSection,
  EmptyState,
  ErrorState,
  FormGrid,
  Input,
  LoadingState,
  NavigationButton,
  Select,
  Textarea,
  TextContent,
  usePermissions,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { classificationQueries, useClassificationActions, useDecisionPreview } from "../api";
import { Evidence, ReviewIssues } from "./Review";

type StudentScope = ClassificationScope & { student_id: string };

// pro predchozi rozhodnuti, aktualni otevrene nalezy patri do ReviewIssues.
export function DecisionHistory({
  scope,
  staff = false,
  onClosure,
}: {
  scope: StudentScope;
  staff?: boolean;
  onClosure?: (id: string) => void;
}) {
  const { t } = useTranslation("grading");
  const [picked, setPicked] = useState("");
  const list = useQuery(
    classificationQueries.decisions(
      {
        group_id: scope.group_id,
        subject_id: scope.subject_id,
        period_from: scope.period_from,
        period_to: scope.period_to,
      },
      scope.student_id,
    ),
  );
  const rows = list.data ?? [];
  const version = rows.find((item) => item.id === picked) ?? rows[0];
  const detail = useQuery(classificationQueries.decision(version?.id ?? ""));
  if (list.error) return <ErrorState error={list.error} onRetry={list.refetch} />;
  if (list.isPending) return <LoadingState layout="inline" />;
  if (!version) return staff ? <EmptyState title={t("noDecision")} /> : null;
  const row = detail.data;
  return (
    <DetailSection title={t("decisionHistory")}>
      {rows.length > 1 && (
        <Select label={t("policyVersion")} value={version.id} onValueChange={setPicked}>
          {rows.map((item) => (
            <option key={item.id} value={item.id}>
              {t("decisionVersion", { version: item.version, value: item.value })}
            </option>
          ))}
        </Select>
      )}
      {detail.error ? (
        <ErrorState error={detail.error} onRetry={detail.refetch} />
      ) : !row ? (
        <LoadingState layout="inline" />
      ) : (
        <>
          <DetailList
            layout="rows"
            items={[
              { key: "value", label: t("decisionValue"), value: <strong>{row.value}</strong> },
              {
                key: "date",
                label: t("decidedAt"),
                value: <DateText value={row.decided_at} includeTime />,
              },
              {
                key: "reason",
                label: t("decisionReason"),
                value: <TextContent>{row.justification}</TextContent>,
              },
              ...(row.correction_reason && staff
                ? [
                    {
                      key: "correction",
                      label: t("decisionCorrection"),
                      value: <TextContent>{row.correction_reason}</TextContent>,
                    },
                  ]
                : []),
              ...(row.source_reference && staff
                ? [{ key: "source", label: t("academic.reference"), value: row.source_reference }]
                : []),
            ]}
          />
          {staff && <Evidence data={row.evidence} />}
          {row.closure_id && onClosure && (
            <NavigationButton
              size="default"
              onClick={() => row.closure_id && onClosure(row.closure_id)}
            >
              {t("showClosure")}
            </NavigationButton>
          )}
        </>
      )}
    </DetailSection>
  );
}

export function DecisionEditor({
  scope,
  student,
  previous,
  summary,
  closed,
  onClose,
  onSaved,
}: {
  scope: StudentScope;
  student: string;
  previous?: ClassificationRead;
  summary?: ClassificationSummary | null;
  closed: boolean;
  onClose: () => void;
  onSaved: (decision: ClassificationRead) => void;
}) {
  const { t } = useTranslation("grading");
  const can = usePermissions();
  const preview = useDecisionPreview();
  const actions = useClassificationActions();
  const [fields, setFields] = useState({
    value: previous?.value ?? "",
    justification: previous?.justification ?? "",
    source_reference: previous?.source_reference ?? "",
    correction_reason: "",
  });
  const update = (key: keyof typeof fields, value: string) => {
    preview.reset();
    setFields({ ...fields, [key]: value });
  };
  const correcting = !!previous || closed;
  const valid =
    !!fields.value.trim() &&
    !!fields.justification.trim() &&
    (!correcting || !!fields.correction_reason.trim());
  const intent: ClassificationIntent = {
    ...scope,
    value: fields.value.trim(),
    justification: fields.justification.trim(),
    source_reference: fields.source_reference.trim() || null,
    correction_reason: fields.correction_reason.trim() || null,
    previous_id: previous?.id ?? null,
    expected_previous_revision: previous?.revision ?? null,
  };
  const result = preview.data;
  const allowed =
    !!result?.confirmation_available &&
    can(result.closure_id ? "grading.classification.correct" : "grading.classification.decide");
  return (
    <CommandForm
      presentation="dialog"
      recoverable
      title={t(correcting ? "correctDecision" : "makeDecision", { student })}
      values={fields}
      disabled={!allowed || !valid || preview.isPending}
      onClose={onClose}
      submitLabel={t("confirmDecision")}
      onSubmit={async () => {
        if (!result || !allowed || !preview.variables) throw new Error(t("reviewUnavailable"));
        return actions.decide({
          ...preview.variables,
          expected_preview_revision: result.preview_revision,
        });
      }}
      onSaved={(data) => onSaved(data as ClassificationRead)}
    >
      {summary && !result && <Evidence data={{ summary }} />}
      {previous && (
        <p>{t("previousDecision", { value: previous.value, version: previous.version })}</p>
      )}
      <FormGrid>
        <Input
          label={t("decisionValue")}
          required
          maxLength={zClassificationIntent.shape.value.maxLength ?? undefined}
          value={fields.value}
          onChange={(event) => update("value", event.target.value)}
        />
        <Input
          label={t("academic.reference")}
          maxLength={
            zClassificationIntent.shape.source_reference.unwrap().unwrap().maxLength ?? undefined
          }
          value={fields.source_reference}
          onChange={(event) => update("source_reference", event.target.value)}
        />
      </FormGrid>
      <Textarea
        required
        label={t("decisionReason")}
        maxLength={zClassificationIntent.shape.justification.maxLength ?? undefined}
        value={fields.justification}
        onChange={(event) => update("justification", event.target.value)}
      />
      {correcting && (
        <Textarea
          required
          label={t("decisionCorrection")}
          maxLength={
            zClassificationIntent.shape.correction_reason.unwrap().unwrap().maxLength ?? undefined
          }
          value={fields.correction_reason}
          onChange={(event) => update("correction_reason", event.target.value)}
        />
      )}
      <Button
        type="button"
        variant="secondary"
        disabled={!valid}
        isLoading={preview.isPending}
        onClick={() => preview.mutate(intent)}
      >
        {t("checkDecision")}
      </Button>
      {preview.error && <ErrorState error={preview.error} onRetry={() => preview.mutate(intent)} />}
      {result && (
        <DetailSection title={t("decisionReview")}>
          <Evidence data={result.evidence} />
          {!!result.allowed_values.length && (
            <p>{t("decisionScale", { values: result.allowed_values.join(", ") })}</p>
          )}
          <ReviewIssues issues={result.issues} />
          {allowed && <p role="status">{t("decisionReady", { student, value: intent.value })}</p>}
        </DetailSection>
      )}
    </CommandForm>
  );
}
