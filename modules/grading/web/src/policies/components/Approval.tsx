import type { ApprovedPolicyRead, PolicyApprovalPreview } from "@bod/api-client";

import { zApprovePolicy, zClassificationIntent } from "@bod/api-client/zod.gen";
import {
  addDays,
  Checkbox,
  CommandForm,
  DateText,
  DetailList,
  DetailSection,
  Dialog,
  EmptyState,
  ErrorState,
  LoadingState,
  RecordRow,
  Stack,
  Textarea,
  TextContent,
  useReferenceNames,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { type Ref, useRef, useState } from "react";

import { formatWeight, standardScale } from "../../assessments/components/GradeWeight";
import { ReviewIssues } from "../../classification/components/Review";
import { policyFields, policyQueries, usePolicyActions } from "../api";

// pro podminky pravidel hodnoceni, vysledek zobraz pres PolicyResult.
const classificationScale = zApprovePolicy.shape.classification_values.unwrap().toJSONSchema();

export function PolicyTerms({ policy }: { policy: Pick<ApprovedPolicyRead, "snapshot"> }) {
  const { t } = useTranslation("grading");
  const fields = policyFields(policy);
  const severity = fields.severity;
  return (
    <DetailList
      layout="rows"
      items={[
        {
          key: "weight",
          label: t("weight"),
          value:
            fields.min && fields.max
              ? [formatWeight(fields.min), formatWeight(fields.max)].join(" – ")
              : t("noPolicyCheck"),
        },
        { key: "scale", label: t("assessmentScale"), value: fields.values.join(", ") },
        {
          key: "severity",
          label: t("severity"),
          value:
            severity === "human_review" || severity === "warning" || severity === "error"
              ? t(severity)
              : t("reviewUnavailable"),
        },
      ]}
    />
  );
}

export function Approval({
  id,
  onClose,
  onSaved,
}: {
  id: string;
  onClose: () => void;
  onSaved: (id: string) => void;
}) {
  const { t } = useTranslation("grading");
  const query = useQuery(policyQueries.preview(id));
  const closeForm = useRef<(() => void) | null>(null);
  const preview = query.error ? undefined : query.data;
  return (
    <Dialog
      open
      showCancel={!preview?.confirmation_available}
      initialFocus="title"
      title={t("approvePolicy")}
      onClose={() => (closeForm.current ?? onClose)()}
    >
      {preview ? (
        <ApprovalForm
          key={preview.revision}
          preview={preview}
          onClose={onClose}
          closeRef={closeForm}
          onSaved={onSaved}
        />
      ) : query.error ? (
        <ErrorState error={query.error} onRetry={query.refetch} />
      ) : (
        <LoadingState layout="detail" />
      )}
    </Dialog>
  );
}

function ApprovalForm({
  preview,
  closeRef,
  onClose,
  onSaved,
}: {
  preview: PolicyApprovalPreview;
  closeRef: Ref<() => void>;
  onClose: () => void;
  onSaved: (id: string) => void;
}) {
  const { t } = useTranslation("grading");
  const actions = usePolicyActions();
  const fields = policyFields(preview);
  const mustAllow = fields.severity === "human_review";
  const [values, set] = useState({ reason: "", allow: mustAllow, scale: standardScale.join("\n") });
  const scale = values.scale
    .split("\n")
    .map((item) => item.trim())
    .filter(Boolean);
  const valid =
    zApprovePolicy.shape.classification_values.safeParse(scale).success &&
    scale.every((item) => zClassificationIntent.shape.value.safeParse(item).success) &&
    new Set(scale).size === scale.length;
  const summary = (
    <>
      <DetailSection title={fields.title || t("policyTitle")}>
        <p>{fields.source}</p>
        <TextContent>{fields.text}</TextContent>
        {preview.constraints_available && <PolicyTerms policy={preview} />}
      </DetailSection>
      <ReviewIssues issues={preview.blockers.map((code) => ({ code }))} />
    </>
  );
  if (!preview.confirmation_available) return summary;
  return (
    <CommandForm
      presentation="inline"
      closeRef={closeRef}
      recoverable
      title={t("approvePolicy")}
      values={values}
      onClose={onClose}
      submitLabel={t("enforcePolicy")}
      disabled={!values.reason.trim() || !valid}
      onSubmit={() =>
        actions.approve(preview.draft_id, {
          expected_revision: preview.revision,
          allow_exceptions: values.allow,
          reason: values.reason.trim(),
          classification_values: scale,
        })
      }
      onSaved={(data) => onSaved((data as ApprovedPolicyRead).id)}
    >
      {summary}
      <p>{t("approvalEffect")}</p>
      <Textarea
        required
        label={t("policyDecisionScale")}
        value={values.scale}
        onChange={(event) => set({ ...values, scale: event.target.value })}
      />
      {!valid && (
        <p role="alert">
          {t("invalidScale", {
            min: classificationScale.minItems ?? 0,
            max: classificationScale.maxItems ?? "∞",
            length: zClassificationIntent.shape.value.maxLength ?? "∞",
          })}
        </p>
      )}
      <Checkbox
        label={t("allowExceptions")}
        checked={values.allow}
        disabled={mustAllow}
        onChange={(event) => set({ ...values, allow: event.target.checked })}
      />
      {mustAllow && <p>{t("exceptionRequired")}</p>}
      <Textarea
        required
        maxLength={zApprovePolicy.shape.reason.maxLength ?? undefined}
        label={t("approvalReason")}
        value={values.reason}
        onChange={(event) => set({ ...values, reason: event.target.value })}
      />
    </CommandForm>
  );
}

export function ApprovedPolicies({ year, initial }: { year: string; initial: string }) {
  const { t } = useTranslation("grading");
  const query = useQuery(policyQueries.approved(year));
  const [selected, select] = useState(initial);
  const names = useReferenceNames(["subjects"]);
  if (!year) return <EmptyState title={t("chooseSchoolYear")} />;
  if (query.error) return <ErrorState error={query.error} onRetry={query.refetch} />;
  if (query.isPending) return <LoadingState />;
  if (!query.data.length) return <EmptyState title={t("noApproved")} />;
  const current = query.data.find((item) => item.id === selected);
  const subject = (row: ApprovedPolicyRead) =>
    row.subject_id ? (names.subjects?.[row.subject_id] ?? t("unknownSubject")) : t("allSubjects");
  const dates = (row: ApprovedPolicyRead) => (
    <>
      <DateText value={row.effective_from} />
      {" – "}
      <DateText value={addDays(row.effective_to, -1)} />
    </>
  );
  function detail(current: ApprovedPolicyRead) {
    const fields = policyFields(current);
    return (
      <Dialog open showCancel title={fields.title || subject(current)} onClose={() => select("")}>
        <Stack spacing="compact">
          <p>
            {subject(current)}, {t("policyVersionValue", { version: current.version })}
          </p>
          <p>{dates(current)}</p>
          <TextContent>{fields.text}</TextContent>
          <PolicyTerms policy={current} />
          <DetailList
            layout="rows"
            items={[
              { key: "source", label: t("policySource"), value: fields.source },
              {
                key: "date",
                label: t("approvedAt"),
                value: <DateText value={current.approved_at} includeTime />,
              },
              { key: "reason", label: t("approvalReason"), value: current.approval_reason },
              {
                key: "scale",
                label: t("decisionValue"),
                value: current.classification_values.join(", "),
              },
              {
                key: "exceptions",
                label: t("policyExceptions"),
                value: t(current.allow_exceptions ? "exceptionsAllowed" : "exceptionsBlocked"),
              },
            ]}
          />
        </Stack>
      </Dialog>
    );
  }
  return (
    <>
      {" "}
      {current && detail(current)}
      <ul className="ui-plain-list">
        {query.data.map((row) => (
          <RecordRow
            key={row.id}
            title={policyFields(row).title || subject(row)}
            open={{ label: t("open"), onClick: () => select(row.id) }}
          >
            <p>
              {subject(row)}, {t("policyVersionValue", { version: row.version })}
            </p>
            <p>{dates(row)}</p>
          </RecordRow>
        ))}
      </ul>
    </>
  );
}
