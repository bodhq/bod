import type { ReportIssue } from "@bod/api-client";
import type { CollectionReview } from "../hooks/useCollectionReview";

import {
  ChoiceGroup,
  clampPageOffset,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  MoreRows,
  NavigationButton,
  RecordRow,
  usePermissions,
  useTranslation,
  ValueText,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";

import { reportIssueKey } from "../../../i18n/report-issues";
import { registryQueries } from "../../../registry/api";
import { useReportAccess } from "../hooks/useReportAccess";
import { studentName } from "./ReportingRecords";

const pageSize = 20;

export function ReportFindings({
  issues,
  review,
  busy,
}: {
  issues: ReportIssue[];
  review: CollectionReview;
  busy: boolean;
}) {
  const { t } = useTranslation("school");
  const access = useReportAccess();
  const can = usePermissions();
  const hasStudents = can("registry.manage") && issues.some((issue) => !!issue.student_id);
  const students = useQuery({ ...registryQueries.students(true), enabled: hasStudents });
  if (!issues.length) return <p role="status">{t("review.clear")}</p>;
  const byId = new Map(students.isSuccess ? students.data.map((row) => [row.id, row]) : []);
  const warnings = issues.filter((row) => row.severity === "warning").length;
  const needle = review.search.trim().toLocaleLowerCase();
  const matches = issues.flatMap((issue, index) => {
    const severity = issue.severity ?? "error";
    if (review.severity !== "all" && severity !== review.severity) return [];
    const student = hasStudents && issue.student_id ? byId.get(issue.student_id) : undefined;
    const identified =
      student && (!issue.person_id || issue.person_id === student.person_id) ? student : undefined;
    const name = identified ? studentName(identified) : "";
    const message = t(reportIssueKey(issue.code));
    if (needle && ![name, message, issue.field].join(" ").toLocaleLowerCase().includes(needle))
      return [];
    return [{ issue, index, name, student: identified?.id, severity, message }];
  });
  const start = clampPageOffset(review.offset, matches.length, pageSize);
  return (
    <>
      <ChoiceGroup
        variant="filter"
        label={t("review.filter")}
        value={review.severity}
        onChange={review.filter}
        options={[
          { value: "all", label: t("review.all", { count: issues.length }) },
          { value: "error", label: t("review.errors", { count: issues.length - warnings }) },
          { value: "warning", label: t("review.warnings", { count: warnings }) },
        ]}
      />
      <Input
        type="search"
        label={t("review.search")}
        value={review.search}
        onChange={(e) => review.searchFor(e.target.value)}
      />
      {hasStudents && students.isError && (
        <ErrorState error={students.error} onRetry={students.refetch} />
      )}
      {hasStudents && students.isPending ? (
        <LoadingState />
      ) : !matches.length ? (
        <EmptyState
          title={t("review.noMatches")}
          action={
            <NavigationButton
              size="default"
              onClick={() => {
                review.searchFor("");
                review.filter("all");
              }}
            >
              {t("review.reset")}
            </NavigationButton>
          }
        />
      ) : (
        <ul className="ui-plain-list">
          {matches
            .slice(0, start + pageSize)
            .map(({ issue, index, student, name, severity, message }) => {
              const target = student ? { student, name, issue } : undefined;
              const canCreate = issue.code === "registry_student_reporting_data_missing";
              return (
                <RecordRow
                  key={issue.item_id ?? index}
                  title={
                    issue.student_id ? name || t("review.unknownStudent") : t("review.collection")
                  }
                  metadata={
                    <>
                      <ValueText emphasis tone={severity === "warning" ? "warning" : "danger"}>
                        {t(severity === "warning" ? "report.warning" : "report.issue")}
                      </ValueText>
                      {issue.field && <ValueText kind="code">{issue.field}</ValueText>}
                    </>
                  }
                  actions={
                    target && (
                      <>
                        {access?.write && (issue.record_id || canCreate) && (
                          <NavigationButton
                            size="default"
                            disabled={busy}
                            onClick={() => review.open({ ...target, source: "record" })}
                          >
                            {t(issue.record_id ? "review.record" : "report.add")}
                          </NavigationButton>
                        )}
                        <NavigationButton
                          size="default"
                          disabled={busy}
                          onClick={() => review.open({ ...target, source: "study" })}
                        >
                          {t("admin.studyHistory")}
                        </NavigationButton>
                      </>
                    )
                  }
                >
                  <p>{message}</p>
                </RecordRow>
              );
            })}
        </ul>
      )}
      <MoreRows
        offset={start}
        pageSize={pageSize}
        total={matches.length}
        onChange={review.setOffset}
      />
    </>
  );
}
