import type { DivisionInterval } from "@bod/api-client";

import {
  addDays,
  DetailList,
  DetailSection,
  dateLabel,
  ErrorState,
  LoadingState,
  Pagination,
  RecordRow,
  useReferenceNames,
  useTranslation,
  ValueGroup,
  ValueText,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { groupInspectionQueries } from "../api";

export function DivisionCompleteness({ division }: { division: string }) {
  const { t } = useTranslation("school");
  const query = useQuery(groupInspectionQueries.completeness(division));
  const [offset, setOffset] = useState(0);
  const names = useReferenceNames(["users"]);
  const issues = query.data?.issues ?? [];
  const count = (field: "missing_student_ids" | "duplicate_student_ids" | "extra_student_ids") =>
    new Set(issues.flatMap((issue) => issue[field])).size;
  const fields = [
    { key: "missing_student_ids", label: t("inspection.missing") },
    { key: "duplicate_student_ids", label: t("inspection.duplicate") },
    { key: "extra_student_ids", label: t("inspection.extra") },
  ] as const;
  const students = (ids: string[]) => (
    <ValueGroup>
      {ids
        .filter((id) => names.users?.[id])
        .map((id) => (
          <ValueText key={id}>{names.users?.[id]}</ValueText>
        ))}
      {ids.some((id) => !names.users?.[id]) && (
        <ValueText>
          {t("inspection.unresolved", { count: ids.filter((id) => !names.users?.[id]).length })}
        </ValueText>
      )}
    </ValueGroup>
  );
  return (
    <DetailSection title={t("inspection.completeness")}>
      <p>{t("inspection.hint")}</p>
      {query.isPending ? (
        <LoadingState />
      ) : query.error ? (
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      ) : (
        <>
          <ValueText tone={query.data.complete ? "success" : "danger"}>
            {t(query.data.complete ? "inspection.complete" : "inspection.incomplete")}
          </ValueText>
          {!query.data.complete && (
            <>
              {fields.some((field) => count(field.key) > 0) && (
                <DetailList
                  layout="columns"
                  items={fields.map((field) => ({
                    key: field.key,
                    label: field.label,
                    value: String(count(field.key)),
                  }))}
                />
              )}
              <ul className="ui-plain-list">
                {issues.slice(offset, offset + 10).map((issue: DivisionInterval) => (
                  <RecordRow
                    key={`${issue.valid_from}:${issue.valid_to}`}
                    title={t("inspection.interval", {
                      from: dateLabel(issue.valid_from),
                      to: dateLabel(addDays(issue.valid_to, -1)),
                    })}
                  >
                    {issue.group_count < 2 && <p>{t("inspection.groupsMissing")}</p>}
                    {fields
                      .filter((field) => issue[field.key].length)
                      .map((field) => (
                        <DetailSection key={field.key} title={field.label}>
                          {students(issue[field.key])}
                        </DetailSection>
                      ))}
                  </RecordRow>
                ))}
              </ul>
              <Pagination
                offset={offset}
                pageSize={10}
                count={issues.slice(offset, offset + 10).length}
                total={issues.length}
                onChange={setOffset}
              />
            </>
          )}
        </>
      )}
    </DetailSection>
  );
}
