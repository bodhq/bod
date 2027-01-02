import type { CheckGrade, DraftCheck, GradeRead, PolicyDraftRead } from "@bod/api-client";
import type { ApiError } from "@bod/core";

import {
  collectPages,
  ErrorState,
  LoadingState,
  request,
  Select,
  Stack,
  useRecordOptions,
  useTranslation,
  ValueText,
} from "@bod/core";
import { useMutation, useQuery } from "@tanstack/react-query";

import { formatWeight } from "../../assessments/components/GradeWeight";

const path = "/api/v1/grading/policy-drafts";

export function usePolicyCheck() {
  const { t } = useTranslation("grading");
  return useMutation({
    mutationFn: async ({ id, body }: { id: string; body: CheckGrade }) => {
      const result = await request<DraftCheck>("POST", `${path}/${id}/check-grade`, { body });
      if (result.policy_draft_id !== id) throw new Error(t("noPolicyCheck"));
      return result;
    },
  });
}

// pro vysledek pravidel hodnoceni, upravy patri do PolicyForm.
export function PolicyResult({ check }: { check: ReturnType<typeof usePolicyCheck> }) {
  const { t } = useTranslation("grading");
  if (check.isPending) return <LoadingState layout="inline" />;
  if (check.isError) {
    return (check.error as ApiError).status === 404 ? (
      <p role="status">{t("noPolicyCheck")}</p>
    ) : (
      <ErrorState error={check.error} onRetry={() => check.mutate(check.variables)} />
    );
  }
  if (!check.data) return null;
  const { findings } = check.data;
  if (!findings.length) return <p role="status">{t("policyNoFindings")}</p>;
  return (
    <div role="status">
      <ul>
        {findings.map((finding) => (
          <li key={JSON.stringify([finding.code, finding.value])}>
            <ValueText tone={finding.severity === "error" ? "danger" : "warning"}>
              <strong>{t(finding.severity)}</strong>
            </ValueText>
            <p>
              {finding.field === "scale" && finding.value
                ? t("ruleMark", { value: finding.value })
                : t(finding.code)}
              {finding.field === "weight" &&
                finding.value &&
                ` ${t("ruleLimit", { value: formatWeight(finding.value) })}`}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}

type RecordToCheck = Pick<GradeRead, "group_id" | "subject_id" | "graded_on" | "weight" | "scale">;

// pro kontrolu pravidel pred potvrzenim, chyby zobraz u dotcene volby.
export function PolicyReview({ record }: { record: RecordToCheck }) {
  const { group_id, subject_id, graded_on, weight, scale } = record;
  const key = JSON.stringify([group_id, subject_id, graded_on, weight, scale]);
  return <RecordReview key={key} record={record} />;
}

function RecordReview({ record }: { record: RecordToCheck }) {
  const { t } = useTranslation("grading");
  const groups = useRecordOptions("teaching_groups");
  const year = groups.rows.find((row) => row.id === record.group_id)?.school_year_id;
  const check = usePolicyCheck();
  const drafts = useQuery({
    queryKey: ["grading", "policy-options", year],
    enabled: !!year,
    queryFn: ({ signal }) =>
      collectPages(
        (offset, limit) =>
          request<PolicyDraftRead[]>("GET", path, {
            signal,
            query: { school_year_id: String(year), offset, limit },
          }),
        signal,
      ),
  });
  const matches = drafts.data?.filter(
    (policy) =>
      policy.school_year_id === year &&
      (!policy.subject_id || policy.subject_id === record.subject_id) &&
      policy.effective_from <= record.graded_on &&
      record.graded_on < policy.effective_to,
  );
  if (drafts.isError) return <ErrorState error={drafts.error} onRetry={drafts.refetch} />;
  if (!matches?.length) return null;
  const selected = matches.find((policy) => policy.id === check.variables?.id);
  return (
    <Stack>
      <Select
        label={t("comparePolicy")}
        value={selected?.id ?? ""}
        onValueChange={(id) => {
          if (!id) check.reset();
          else check.mutate({ id, body: { weight: record.weight, scale: record.scale } });
        }}
      >
        <option value="">{t("choosePolicy")}</option>
        {matches.map((policy) => (
          <option value={policy.id} key={policy.id}>
            {policy.title}, {t("policyVersionValue", { version: policy.version })}
          </option>
        ))}
      </Select>
      {selected && (
        <>
          <p>{selected.source_document_reference}</p>
          <PolicyResult check={check} />
          <p>{t("policyDraftHint")}</p>
        </>
      )}
    </Stack>
  );
}
