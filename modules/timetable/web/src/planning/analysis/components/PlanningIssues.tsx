import type { TimetableIssue } from "@bod/api-client/types.gen";
import type { useTimetableStudio } from "../../editor/hooks/useTimetableStudio";

import {
  Badge,
  BadgeGroup,
  Button,
  DateBadge,
  DetailList,
  Pagination,
  RecordRow,
  type Row,
  useTranslation,
} from "@bod/core";
import { useId, useState } from "react";

import { combineStudentFindings, isPreferenceFinding } from "../findings";
import { analysisCs } from "../messages";

export function PlanningIssues({
  issues,
  onLocate,
  onRule,
  context,
  grouped = true,
  explain = true,
  resolved = false,
}: {
  issues: TimetableIssue[];
  onLocate?: (id: string, week: string) => void;
  onRule?: (id: string) => void;
  grouped?: boolean;
  explain?: boolean;
  resolved?: boolean;
  context?: Omit<
    Pick<ReturnType<typeof useTimetableStudio>, "assignments" | "subject" | "group" | "name">,
    "assignments"
  > & { assignments: Row[]; entries?: Row[] };
}) {
  const { t, i18n } = useTranslation("timetable");
  issues = combineStudentFindings(issues);
  const clock = (value: string, zone?: string | null) =>
    new Intl.DateTimeFormat(i18n.resolvedLanguage, {
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      timeZone: zone ?? "UTC",
    }).format(new Date(value));
  const status = (issue: TimetableIssue) => (
    <Badge
      kind="status"
      tone={
        resolved
          ? "success"
          : issue.severity === "error"
            ? "danger"
            : isPreferenceFinding(issue)
              ? "info"
              : "warning"
      }
    >
      {t(
        resolved
          ? "analysis.resolvedFinding"
          : issue.severity === "error"
            ? "review.error"
            : isPreferenceFinding(issue)
              ? "analysis.preferenceFinding"
              : "review.warning",
      )}
    </Badge>
  );
  const [expanded, setExpanded] = useState("");
  const [offset, setOffset] = useState(0);
  const id = useId();
  const title = (issue: TimetableIssue) =>
    `analysis.${issue.code}` in analysisCs
      ? t(`analysis.${issue.code}` as "analysis.otherFinding")
      : t("analysis.otherFinding");
  const groups = new Map<string, TimetableIssue[]>();
  for (const issue of issues) {
    const key = `${issue.severity}:${isPreferenceFinding(issue) ? "preference" : "review"}:${issue.code}`;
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
              metadata={status(first)}
              actions={
                <div className="page-actions">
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
                  {onRule &&
                    first.preference_id &&
                    findings.every((issue) => issue.preference_id === first.preference_id) && (
                      <Button variant="secondary" onClick={() => onRule(first.preference_id ?? "")}>
                        {t("analysis.openRule")}
                      </Button>
                    )}
                </div>
              }
            >
              <p>{t("analysis.findingTotal", { count: findings.length })}</p>
              {isPreferenceFinding(first) && <p>{t("analysis.preferenceHint")}</p>}
              {first.code === "gaps" && <p>{t("analysis.gapAdvice")}</p>}
              {first.code === "late_end" && <p>{t("analysis.lateEndAdvice")}</p>}
              {first.gap_intervals?.length || first.actual_end ? (
                <p>{t("analysis.firstOccurrenceTimes")}</p>
              ) : null}
              <div id={contentId} hidden={!open}>
                {open && (
                  <>
                    <PlanningIssues
                      issues={page}
                      grouped={false}
                      explain={false}
                      resolved={resolved}
                      context={context}
                      onLocate={onLocate}
                      onRule={onRule}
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
      {issues.map((issue, index) => {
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
                {status(issue)}
                {issue.first_date && <DateBadge value={issue.first_date} />}
                {(issue.occurrences ?? 0) > 1 && (
                  <Badge kind="count">
                    {t("suggestions.occurrences", { count: issue.occurrences ?? 1 })}
                  </Badge>
                )}
              </>
            }
          >
            {explain && index === 0 && isPreferenceFinding(issue) && (
              <p>{t("analysis.preferenceHint")}</p>
            )}
            {!isPreferenceFinding(issue) && !!issue.recommendation && <p>{issue.recommendation}</p>}
            <DetailList
              items={[
                ...(issue.teacher_id && context
                  ? [
                      {
                        key: "teacher",
                        label: t("analysis.teacher"),
                        value: context.name(issue.teacher_id, "users", t("studio.teacher")),
                      },
                    ]
                  : []),
                ...(issue.student_ids?.length
                  ? [
                      {
                        key: "students",
                        label: t("analysis.affected_students"),
                        value: issue.student_ids.length,
                      },
                    ]
                  : []),
                ...(issue.gap_count != null
                  ? [
                      {
                        key: "gap-count",
                        label: t("analysis.gapCount"),
                        value: issue.gap_count,
                      },
                    ]
                  : []),
                ...(issue.gap_limit != null
                  ? [
                      {
                        key: "gap-limit",
                        label: t("analysis.gapTarget"),
                        value: issue.gap_limit,
                      },
                    ]
                  : []),
                ...(issue.actual_end
                  ? [
                      {
                        key: "actual-end",
                        label: t("analysis.actualEnd"),
                        value: clock(issue.actual_end, issue.timezone),
                      },
                    ]
                  : []),
                ...(issue.preferred_end
                  ? [
                      {
                        key: "preferred-end",
                        label: t("analysis.preferredEnd"),
                        value: issue.preferred_end.slice(0, 5),
                      },
                    ]
                  : []),
                ...(issue.gap_intervals ?? []).map((gap, index) => ({
                  key: `gap-${index}`,
                  label: t("analysis.freeInterval"),
                  value: `${clock(gap.starts_at, issue.timezone)}–${clock(gap.ends_at, issue.timezone)}`,
                })),
              ]}
            />
            {explain && index === 0 && (issue.gap_intervals?.length || issue.actual_end) ? (
              <p>{t("analysis.firstOccurrenceTimes")}</p>
            ) : null}
            {issue.gap_intervals?.some((gap) => gap.overlaps_lunch_window) && issue.teacher_id && (
              <p>{t("analysis.possibleTeacherLunch")}</p>
            )}
            {explain && index === 0 && issue.code === "gaps" && <p>{t("analysis.gapAdvice")}</p>}
            {explain && index === 0 && issue.code === "late_end" && (
              <p>{t("analysis.lateEndAdvice")}</p>
            )}
            {onRule && issue.preference_id && (
              <div className="page-actions">
                <Button variant="secondary" onClick={() => onRule(issue.preference_id ?? "")}>
                  {t("analysis.openRule")}
                </Button>
              </div>
            )}
            {context && !!assignments.length && (
              <ul className="ui-stack">
                {assignments.map((row) => (
                  <li key={String(row.id)} className="flex flex-wrap items-center gap-2">
                    <span>{context.subject(row)}</span>
                    <BadgeGroup>
                      <Badge kind="group">{context.group(row)}</Badge>
                      {row.teacher_id !== issue.teacher_id && (
                        <Badge kind="person">
                          {context.name(row.teacher_id, "users", t("studio.teacher"))}
                        </Badge>
                      )}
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
