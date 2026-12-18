import type { CreateGrade, GradeRead, PolicyExceptionRead } from "@bod/api-client";

import {
  type ApiError,
  Button,
  DateText,
  DetailList,
  DetailSection,
  ErrorState,
  LoadingState,
  Pagination,
  Textarea,
  TextContent,
  useConfirm,
  usePermissions,
  useTranslation,
  ValueText,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { academicQueries } from "../../academic/api";
import { formatWeight } from "../../assessments/components/GradeWeight";
import { policyFields, policyQueries, usePolicyActions } from "../api";
import { PolicyTerms } from "./Approval";

type Mark = Omit<CreateGrade, "command_id">;

export function GradeExceptions({ grade }: { grade: GradeRead }) {
  const ids = new Set(
    (grade.policy_context ?? []).flatMap((item) =>
      typeof item.exception_id === "string" ? [item.exception_id] : [],
    ),
  );
  return (
    <>
      {[...ids].map((id) => (
        <ExceptionDetail key={id} id={id} />
      ))}
    </>
  );
}

function ExceptionDetail({ id, onRevoked }: { id: string; onRevoked?: () => void }) {
  const { t } = useTranslation("grading");
  const query = useQuery(policyQueries.exception(id));
  const actions = usePolicyActions();
  const confirm = useConfirm();
  const row = query.data;
  if (query.error) return <ErrorState error={query.error} onRetry={query.refetch} />;
  if (!row) return <LoadingState layout="inline" />;
  const active =
    !row.revoked_at && !row.used_by_grade_id && Date.parse(row.expires_at) > Date.now();
  return (
    <DetailSection
      title={t("exceptionDetail")}
      actions={
        active && (
          <Button
            type="button"
            tone="danger"
            variant="secondary"
            disabled={query.isFetching || actions.isPending}
            onClick={() =>
              confirm({
                title: t("revokeException"),
                description: t("revokeHint"),
                confirmLabel: t("revokeException"),
                destructive: true,
                onConfirm: async () => {
                  await actions.revoke(row.id, { expected_revision: row.revision });
                  onRevoked?.();
                },
              })
            }
          >
            {t("revokeException")}
          </Button>
        )
      }
    >
      <p role="status">
        {t(
          row.revoked_at
            ? "exceptionRevoked"
            : row.used_by_grade_id
              ? "exceptionUsed"
              : active
                ? "exceptionReady"
                : "exceptionExpired",
        )}
      </p>
      <DetailList
        layout="columns"
        items={[
          {
            key: "granted",
            label: t("approvedAt"),
            value: <DateText value={row.approved_at} includeTime />,
          },
          {
            key: "expires",
            label: t("exceptionExpiry"),
            value: <DateText value={row.expires_at} includeTime />,
          },
        ]}
      />
      <TextContent>{row.justification}</TextContent>
    </DetailSection>
  );
}

export function BlockedGrade({
  grade,
  error,
  attempt,
}: {
  grade: Mark;
  error: unknown;
  attempt?: Record<string, unknown>;
}) {
  const { t } = useTranslation("grading");
  const can = usePermissions();
  const failure = error as ApiError | null;
  if (
    failure?.reason !== "grading_policy_blocked" ||
    JSON.stringify(attempt) !== JSON.stringify(grade)
  )
    return null;
  const findings = failure.context?.findings;
  const ids = new Set<string>();
  const reasons = new Set<string>();
  if (Array.isArray(findings))
    for (const finding of findings) {
      if (typeof finding?.policy_id === "string") ids.add(finding.policy_id);
      if (typeof finding?.code === "string") reasons.add(finding.code);
    }
  return (
    <DetailSection title={t("blockedGrade")}>
      {[...reasons].map((reason) => (
        <p key={reason}>
          <ValueText tone="danger">
            {t(
              reason === "weight_below_minimum" ||
                reason === "weight_above_maximum" ||
                reason === "scale_value_not_allowed"
                ? reason
                : "reviewUnavailable",
            )}
          </ValueText>
        </p>
      ))}
      {failure.context?.exception_available === true &&
      can("grading.policy.override") &&
      ids.size ? (
        <ExceptionOptions key={JSON.stringify(grade)} grade={grade} ids={ids} />
      ) : (
        <p>{t("changeBlockedGrade")}</p>
      )}
    </DetailSection>
  );
}

function ExceptionOptions({ grade, ids }: { grade: Mark; ids: Set<string> }) {
  const { t } = useTranslation("grading");
  const course = useQuery(academicQueries.course(grade, true));
  const approved = useQuery(
    policyQueries.approved(course.data?.school_year_id ?? "", grade.subject_id),
  );
  const actions = usePolicyActions();
  const [reason, setReason] = useState("");
  const [receipt, setReceipt] = useState<PolicyExceptionRead>();
  if (receipt)
    return (
      <ExceptionDetail
        id={receipt.id}
        onRevoked={() => {
          setReason("");
          setReceipt(undefined);
        }}
      />
    );
  if (course.error) return <ErrorState error={course.error} onRetry={course.refetch} />;
  if (approved.error) return <ErrorState error={approved.error} onRetry={approved.refetch} />;
  if (course.isPending || approved.isPending) return <LoadingState layout="inline" />;
  const rule = approved.data.find((item) => ids.has(item.id) && item.allow_exceptions);
  if (!rule) return <p>{t("changeBlockedGrade")}</p>;
  return (
    <div className="ui-stack">
      <strong>{policyFields(rule).title}</strong>
      <PolicyTerms policy={rule} />
      <ExceptionHistory key={rule.id} policy={rule.id} student={grade.student_id} />
      <p>{t("exceptionScope", { value: grade.value, weight: formatWeight(grade.weight ?? 1) })}</p>
      <Textarea
        label={t("exceptionReason")}
        value={reason}
        maxLength={10000}
        onChange={(event) => setReason(event.target.value)}
      />
      {actions.error && <ErrorState error={actions.error} />}
      <Button
        type="button"
        variant="secondary"
        disabled={!reason.trim() || approved.isFetching}
        isLoading={actions.isPending}
        onClick={() => {
          void actions
            .grant(rule.id, {
              ...grade,
              expected_policy_revision: rule.revision,
              justification: reason.trim(),
            })
            .then(setReceipt)
            .catch(() => {});
        }}
      >
        {t("grantException")}
      </Button>
    </div>
  );
}

function ExceptionHistory({ policy, student }: { policy: string; student: string }) {
  const { t } = useTranslation("grading");
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<string>();
  const pageSize = 5;
  const query = useQuery(policyQueries.exceptions(policy, student, offset, pageSize + 1));
  if (query.error) return <ErrorState error={query.error} onRetry={query.refetch} />;
  if (!query.data) return <LoadingState layout="inline" />;
  if (!query.data.length && !offset) return null;
  const states = {
    active: "exceptionReady",
    expired: "exceptionExpired",
    used: "exceptionUsed",
    revoked: "exceptionRevoked",
  } as const;
  return (
    <DetailSection title={t("previousExceptions")}>
      {query.data.slice(0, pageSize).map((item) => (
        <div className="ui-stack" key={item.id}>
          <Button
            type="button"
            variant="secondary"
            aria-expanded={selected === item.id}
            onClick={() => setSelected(selected === item.id ? undefined : item.id)}
          >
            <DateText value={item.approved_at} includeTime /> {t(states[item.status])}
          </Button>
          {selected === item.id && <ExceptionDetail id={item.id} />}
        </div>
      ))}
      {(offset > 0 || query.data.length > pageSize) && (
        <Pagination
          offset={offset}
          count={Math.min(pageSize, query.data.length)}
          total={offset + query.data.length}
          pageSize={pageSize}
          onChange={(value) => {
            setSelected(undefined);
            setOffset(value);
          }}
        />
      )}
    </DetailSection>
  );
}
