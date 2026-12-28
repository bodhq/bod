import type { TimetableIssue } from "@bod/api-client/types.gen";
import type { Ref } from "react";
import type { useTimetableStudio } from "../../editor/hooks/useTimetableStudio";

import {
  Badge,
  DateText,
  DetailList,
  dateLabel,
  NavigationButton,
  RecordRow,
  type Row,
  SupportingText,
  useTranslation,
  ValueGroup,
  ValueText,
} from "@bod/core";

import { PlacementTerms } from "../../editor/components/PlacementTerms";
import {
  combineStudentFindings,
  findingIdentity,
  findingTitleKey,
  isPreferenceFinding,
} from "../findings";
import { FindingGroups } from "./FindingGroups";

// pro nalezy v planu, pro samotna pravidla pouzij PlanningRules.
export function PlanningIssues({
  issues,
  onLocate,
  returnTarget,
  listRef,
  onRule,
  context,
  grouped = true,
  inGroup = false,
  explain = true,
  resolved = false,
}: {
  issues: TimetableIssue[];
  onLocate?: (id: string, week: string, finding: string) => void;
  returnTarget?: { finding: string; ref: Ref<HTMLButtonElement> };
  listRef?: Ref<HTMLUListElement>;
  onRule?: (id: string) => void;
  grouped?: boolean;
  inGroup?: boolean;
  explain?: boolean;
  resolved?: boolean;
  context?: Omit<
    Pick<ReturnType<typeof useTimetableStudio>, "assignments" | "subject" | "group" | "name">,
    "assignments"
  > & {
    assignments: Row[];
    entries?: Row[];
    terms?: Pick<ReturnType<typeof useTimetableStudio>, "slots" | "weeks">;
  };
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
  const title = (issue: TimetableIssue) => t(findingTitleKey(issue));
  const groups = new Map<string, TimetableIssue[]>();
  for (const issue of issues) {
    const key = `${issue.severity}:${isPreferenceFinding(issue) ? "preference" : "review"}:${issue.code}`;
    const group = groups.get(key) ?? [];
    group.push(issue);
    groups.set(key, group);
  }
  if (grouped && issues.length > 6 && groups.size < issues.length) {
    return (
      <FindingGroups
        groups={[...groups].flatMap(([key, findings]) => {
          const first = findings[0];
          if (!first) return [];
          const rule = first.preference_id;
          return [
            {
              key,
              title: title(first),
              findings,
              status: status(first),
              action:
                onRule && rule && findings.every((issue) => issue.preference_id === rule) ? (
                  <NavigationButton size="default" onClick={() => onRule(rule)}>
                    {t("analysis.openRule")}
                  </NavigationButton>
                ) : undefined,
            },
          ];
        })}
        renderPage={(rows, nested) => (
          <PlanningIssues
            issues={rows}
            grouped={false}
            inGroup={!!nested}
            explain={explain}
            resolved={resolved}
            context={context}
            onLocate={onLocate}
            onRule={nested?.action ? undefined : onRule}
          />
        )}
      />
    );
  }
  const occurrences = new Map<string, number>();
  return (
    <ul ref={listRef} className="ui-plain-list">
      {issues.map((issue, index) => {
        const identity = findingIdentity(issue.code, issue);
        const occurrence = occurrences.get(identity) ?? 0;
        occurrences.set(identity, occurrence + 1);
        const key = `${identity}:${occurrence}`;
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
        const teacher =
          inGroup && issue.teacher_id && context
            ? context.name(issue.teacher_id, "users", t("studio.teacher"))
            : undefined;
        const headingDate = inGroup && !teacher && issue.first_date;
        return (
          <RecordRow
            key={key}
            title={teacher || (headingDate ? dateLabel(headingDate) : title(issue))}
            actions={
              onLocate &&
              localEntryId && (
                <NavigationButton
                  size="default"
                  ref={key === returnTarget?.finding ? returnTarget.ref : undefined}
                  onClick={() => onLocate(localEntryId, issue.cycle_week_id ?? "", key)}
                >
                  {t("analysis.locate")}
                </NavigationButton>
              )
            }
            metadata={
              <>
                {!inGroup && status(issue)}
                {!headingDate && issue.first_date && <DateText value={issue.first_date} />}
                {(issue.occurrences ?? 0) > 1 && (
                  <ValueText kind="count">
                    {t("suggestions.occurrences", { count: issue.occurrences ?? 1 })}
                  </ValueText>
                )}
              </>
            }
          >
            {issue.code === "consecutive_substitution" &&
              issue.required_consecutive_periods != null &&
              issue.actual_consecutive_periods != null && (
                <p>
                  {t("analysis.consecutiveLength", {
                    required: issue.required_consecutive_periods,
                    actual: issue.actual_consecutive_periods,
                  })}
                </p>
              )}
            {explain && index === 0 && isPreferenceFinding(issue) && (
              <SupportingText>{t("analysis.preferenceHint")}</SupportingText>
            )}
            {!isPreferenceFinding(issue) && !!issue.recommendation && <p>{issue.recommendation}</p>}
            <DetailList
              layout="columns"
              items={[
                ...(!teacher && issue.teacher_id && context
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
            {issue.code === "consecutive_substitution" &&
              issue.required_consecutive_periods != null &&
              issue.actual_consecutive_periods != null && (
                <p>
                  {t("analysis.consecutiveLength", {
                    required: issue.required_consecutive_periods,
                    actual: issue.actual_consecutive_periods,
                  })}
                </p>
              )}
            {explain && index === 0 && (issue.gap_intervals?.length || issue.actual_end) ? (
              <p>{t("analysis.firstOccurrenceTimes")}</p>
            ) : null}
            {issue.gap_intervals?.some((gap) => gap.overlaps_lunch_window) && issue.teacher_id && (
              <p>{t("analysis.possibleTeacherLunch")}</p>
            )}
            {issue.code === "consecutive_substitution" &&
              issue.required_consecutive_periods != null &&
              issue.actual_consecutive_periods != null && (
                <p>
                  {t("analysis.consecutiveLength", {
                    required: issue.required_consecutive_periods,
                    actual: issue.actual_consecutive_periods,
                  })}
                </p>
              )}
            {explain && index === 0 && issue.code === "gaps" && <p>{t("analysis.gapAdvice")}</p>}
            {issue.code === "consecutive_substitution" &&
              issue.required_consecutive_periods != null &&
              issue.actual_consecutive_periods != null && (
                <p>
                  {t("analysis.consecutiveLength", {
                    required: issue.required_consecutive_periods,
                    actual: issue.actual_consecutive_periods,
                  })}
                </p>
              )}
            {explain && index === 0 && issue.code === "late_end" && (
              <p>{t("analysis.lateEndAdvice")}</p>
            )}
            {onRule && issue.preference_id && (
              <div className="page-actions">
                <NavigationButton size="default" onClick={() => onRule(issue.preference_id ?? "")}>
                  {t("analysis.openRule")}
                </NavigationButton>
              </div>
            )}
            {context && !!assignments.length && (
              <ul className="ui-stack" data-spacing="related">
                {assignments.map((row) => (
                  <li key={String(row.id)} className="flex flex-wrap items-center gap-2">
                    <span>{context.subject(row)}</span>
                    <ValueGroup>
                      <ValueText kind="group">{context.group(row)}</ValueText>
                      {row.teacher_id !== issue.teacher_id && (
                        <ValueText kind="person">
                          {context.name(row.teacher_id, "users", t("studio.teacher"))}
                        </ValueText>
                      )}
                    </ValueGroup>
                  </li>
                ))}
              </ul>
            )}
            {context?.terms && entries.length > 0 && (
              <PlacementTerms
                model={{ slots: context.terms.slots, name: context.name }}
                weeks={context.terms.weeks}
                rows={entries}
              />
            )}
            {external && <p>{t("review.externalLesson")}</p>}
          </RecordRow>
        );
      })}
    </ul>
  );
}
