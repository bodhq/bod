import type { TimetableIssue } from "@bod/api-client/types.gen";
import type { useTimetableStudio } from "../../editor/hooks/useTimetableStudio";

import {
  Badge,
  BadgeGroup,
  Button,
  DateBadge,
  Pagination,
  RecordRow,
  type Row,
  useTranslation,
} from "@bod/core";
import { useId, useState } from "react";

import { analysisCs } from "../messages";

export function PlanningIssues({
  issues,
  onLocate,
  context,
  grouped = true,
}: {
  issues: TimetableIssue[];
  onLocate?: (id: string, week: string) => void;
  grouped?: boolean;
  context?: Pick<
    ReturnType<typeof useTimetableStudio>,
    "assignments" | "subject" | "group" | "name"
  > & { entries?: Row[] };
}) {
  const { t } = useTranslation("timetable");
  const [expanded, setExpanded] = useState("");
  const [offset, setOffset] = useState(0);
  const id = useId();
  const title = (issue: TimetableIssue) =>
    `analysis.${issue.code}` in analysisCs
      ? t(`analysis.${issue.code}` as "analysis.otherFinding")
      : issue.message;
  const groups = new Map<string, TimetableIssue[]>();
  for (const issue of issues) {
    const key = `${issue.severity}:${issue.code}`;
    const group = groups.get(key) ?? [];
    group.push(issue);
    groups.set(key, group);
  }
  if (grouped && issues.length > 6 && groups.size < issues.length)
    return (
      <ul className="ui-plain-list">
        {[...groups].map(([key, findings], index) => {
          const first = findings[0];
          if (!first) return null;
          const open = expanded === key;
          const page = findings.slice(offset, offset + 10);
          const contentId = `${id}-${index}`;
          return (
            <RecordRow
              key={key}
              title={title(first)}
              metadata={
                <Badge kind="status" tone={first.severity === "error" ? "danger" : "warning"}>
                  {t(first.severity === "error" ? "review.error" : "review.warning")}
                </Badge>
              }
              actions={
                <Button
                  variant="secondary"
                  aria-expanded={open}
                  aria-controls={contentId}
                  onClick={() => {
                    setExpanded(open ? "" : key);
                    setOffset(0);
                  }}
                >
                  {t(open ? "analysis.hideFindings" : "analysis.showFindings")}
                </Button>
              }
            >
              <p>{t("analysis.findingTotal", { count: findings.length })}</p>
              <div id={contentId} hidden={!open}>
                {open && (
                  <>
                    <PlanningIssues
                      issues={page}
                      grouped={false}
                      context={context}
                      onLocate={onLocate}
                    />
                    <Pagination
                      offset={offset}
                      count={page.length}
                      total={findings.length}
                      pageSize={10}
                      onChange={setOffset}
                    />
                  </>
                )}
              </div>
            </RecordRow>
          );
        })}
      </ul>
    );
  return (
    <ul className="ui-plain-list">
      {issues.map((issue) => {
        const entries =
          context?.entries?.filter((row) => issue.entry_ids?.includes(String(row.id))) ?? [];
        const assignments =
          context?.assignments.filter(
            (row) =>
              issue.teaching_assignment_ids?.includes(String(row.id)) ||
              entries.some((entry) => entry.teaching_assignment_id === row.id),
          ) ?? [];
        const localEntryId = String(
          (context?.entries ? entries[0]?.id : issue.entry_ids?.[0]) ?? "",
        );
        const external =
          context?.entries &&
          issue.entry_ids?.some((id) => !context.entries?.some((row) => row.id === id));
        return (
          <RecordRow
            key={JSON.stringify(issue)}
            title={title(issue)}
            actions={
              onLocate &&
              localEntryId && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => onLocate(String(localEntryId), issue.cycle_week_id ?? "")}
                >
                  {t("analysis.locate")}
                </Button>
              )
            }
            metadata={
              <>
                <Badge kind="status" tone={issue.severity === "error" ? "danger" : "warning"}>
                  {t(issue.severity === "error" ? "review.error" : "review.warning")}
                </Badge>
                {issue.first_date && <DateBadge value={issue.first_date} />}
                {(issue.occurrences ?? 0) > 1 && (
                  <Badge kind="count">
                    {t("suggestions.occurrences", { count: issue.occurrences ?? 1 })}
                  </Badge>
                )}
              </>
            }
          >
            {!!issue.recommendation && <p>{issue.recommendation}</p>}
            {context && !!assignments.length && (
              <ul className="ui-stack">
                {assignments.map((row) => (
                  <li key={String(row.id)} className="flex flex-wrap items-center gap-2">
                    <span>{context.subject(row)}</span>
                    <BadgeGroup>
                      <Badge kind="group">{context.group(row)}</Badge>
                      <Badge kind="person">
                        {context.name(row.teacher_id, "users", t("studio.teacher"))}
                      </Badge>
                    </BadgeGroup>
                  </li>
                ))}
              </ul>
            )}
            {external && <p>{t("review.externalLesson")}</p>}
          </RecordRow>
        );
      })}
    </ul>
  );
}
