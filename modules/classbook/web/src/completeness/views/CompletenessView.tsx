import type { ClassbookCompleteness } from "@bod/api-client";

import {
  Badge,
  Button,
  DateRangePicker,
  Dialog,
  EmptyState,
  ErrorState,
  FormGrid,
  LoadingState,
  MoreRows,
  Panel,
  PanelHeader,
  PanelToolbar,
  RecordRow,
  Select,
  Skeleton,
  useTranslation,
  ValueGroup,
  ValueText,
} from "@bod/core";
import { useQueries } from "@tanstack/react-query";
import { useState } from "react";

import { DeadlinePoliciesButton } from "../../policies/components/DeadlinePolicies";
import { completenessQuery, type Period, useCompleteness } from "../hooks/useCompleteness";
import { ClassFindings } from "./ClassFindings";

const pageSize = 6;

function SchoolOverview({
  groups,
  period,
  onSelect,
}: {
  groups: { id: string; name: string }[];
  period: Period;
  onSelect: (id: string) => void;
}) {
  const { t } = useTranslation("classbook");
  const [offset, setOffset] = useState(0);
  const start = offset < groups.length ? offset : 0;
  const page = groups.slice(0, start + pageSize);
  const results = useQueries({
    queries: page.map((row) => completenessQuery(row.id, period, 0, 1)),
  });
  const rows = page.map((row, index) => ({ ...row, result: results[index] }));
  function findings(data: ClassbookCompleteness) {
    return [
      {
        label: t("completeness.unlinked"),
        count: data.unlinked_lessons + data.unlinked_extra_lessons,
      },
      { label: t("completeness.unsigned"), count: data.unsigned_entries },
      { label: t("completeness.absentParticipants"), count: data.missing_participants },
      { label: t("completeness.attendance"), count: data.missing_attendance },
      { label: t("completeness.unresolved"), count: data.unresolved_absences },
    ].filter((issue) => issue.count > 0);
  }
  return (
    <>
      <ul className="ui-plain-list classbook-checks" aria-label={t("completeness.school")}>
        {rows.map(({ id, name, result }) => {
          if (!result || result.isPending)
            return (
              <RecordRow key={id} title={name}>
                <Skeleton />
              </RecordRow>
            );
          if (result.isError)
            return (
              <RecordRow
                key={id}
                title={name}
                actions={
                  <Button variant="secondary" onClick={() => void result.refetch()}>
                    {t("completeness.retry")}
                  </Button>
                }
              >
                <ValueText tone="warning">{t("completeness.failed")}</ValueText>
              </RecordRow>
            );
          const data = result.data;
          const problems = findings(data);
          const checked =
            data.checked_scheduled_lessons + data.checked_extra_lessons > 0 ||
            data.checked_entries > 0;
          return (
            <RecordRow
              key={id}
              title={name}
              badge={
                checked && data.total_issues > 0 ? (
                  <Badge kind="status" tone="warning">
                    {t("desk.check")} {data.total_issues}
                  </Badge>
                ) : undefined
              }
              open={{ label: t("completeness.inspect"), onClick: () => onSelect(id) }}
            >
              {problems.length ? (
                <ValueGroup className="classbook-problems">
                  {problems.map((issue) => (
                    <ValueText key={issue.label}>
                      {issue.label} <strong>{issue.count}</strong>
                    </ValueText>
                  ))}
                </ValueGroup>
              ) : data.total_issues ? (
                <ValueText tone="warning">
                  {t("completeness.moreFindings", { count: data.total_issues })}
                </ValueText>
              ) : (
                <ValueText tone={checked ? "success" : "neutral"}>
                  {t(checked ? "completeness.empty" : "completeness.noLessons")}
                </ValueText>
              )}
              {checked && (
                <span className="attendance-hint">
                  {t("completeness.checked", {
                    lessons: data.checked_scheduled_lessons + data.checked_extra_lessons,
                    entries: data.checked_entries,
                  })}
                </span>
              )}
            </RecordRow>
          );
        })}
      </ul>
      {groups.length > pageSize && (
        <MoreRows offset={start} pageSize={pageSize} total={groups.length} onChange={setOffset} />
      )}
    </>
  );
}

export function CompletenessView() {
  const { t } = useTranslation("classbook");
  const model = useCompleteness();
  const { year, groups, selected, period, rangeError, tooLong } = model;
  const error = rangeError || (tooLong ? t("completeness.range") : undefined);
  return (
    <Panel stack>
      <PanelHeader
        variant="page"
        title={t("completeness.title")}
        description={t("completeness.description")}
      />
      <PanelToolbar>
        <DeadlinePoliciesButton />
      </PanelToolbar>
      {model.failed ? (
        <ErrorState error={model.failed.error} onRetry={model.failed.refetch} />
      ) : model.loading ? (
        <LoadingState />
      ) : !year ? (
        <EmptyState title={t("completeness.noClasses")} />
      ) : (
        <>
          <FormGrid layout="filters">
            <Select label={t("completeness.year")} value={year.id} onValueChange={model.changeYear}>
              {model.years.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </Select>
            <Select
              searchable
              label={t("completeness.class")}
              value={selected?.id ?? ""}
              onValueChange={model.changeClass}
            >
              <option value="">{t("completeness.school")}</option>
              {groups.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </Select>
            <DateRangePicker
              label={t("completeness.period")}
              value={period}
              onChange={model.changePeriod}
              presets
              error={error}
            />
          </FormGrid>
          {!error &&
            (groups.length === 0 ? (
              <EmptyState title={t("completeness.noClasses")} />
            ) : (
              <>
                <SchoolOverview
                  key={year.id}
                  groups={groups}
                  period={period}
                  onSelect={model.changeClass}
                />
                {selected && (
                  <Dialog
                    open
                    showCancel
                    size="wide"
                    title={selected.name}
                    onClose={() => model.changeClass("")}
                  >
                    <Panel stack>
                      <ClassFindings
                        key={[selected.id, period.from, period.to].join(":")}
                        classId={selected.id}
                        period={period}
                      />
                    </Panel>
                  </Dialog>
                )}
              </>
            ))}
        </>
      )}
    </Panel>
  );
}
