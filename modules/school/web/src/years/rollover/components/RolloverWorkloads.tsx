import type { YearRolloverModel } from "../hooks/useYearRollover";

import {
  Checkbox,
  clampPageOffset,
  DetailSection,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  MoreRows,
  NavigationButton,
  RecordRow,
  Select,
  searchText,
  ValueGroup,
  ValueText,
} from "@bod/core";
import { useState } from "react";

export function RolloverWorkloads({ model: m }: { model: YearRolloverModel }) {
  const { t } = m;
  const [search, setSearch] = useState("");
  const [offset, setOffset] = useState(0);
  const [plan, setPlan] = useState("");
  if (!m.copyTeaching) return null;
  if (m.workloadContextError || m.workloadContextPending) {
    return (
      <DetailSection title={t("rollover.workloadSelection")}>
        {m.workloadContextError ? (
          <ErrorState error={m.workloadContextError} onRetry={m.reloadWorkloadContext} />
        ) : (
          <LoadingState>{t("rollover.loading")}</LoadingState>
        )}
      </DetailSection>
    );
  }
  const available = m.workloads.filter((row) => !row.skip_reasons.includes("group_not_copied"));
  const selected = available.filter((row) => m.selectedAssignments.has(row.id));
  const matches = m.workloads.filter(
    (row) =>
      (!plan || m.assignmentPlans.get(row.id) === plan) &&
      searchText(
        `${row.subject_name ?? ""} ${row.group_name ?? ""} ${row.teacher_name ?? ""} ${m.plansById.get(m.assignmentPlans.get(row.id) ?? "") ?? ""}`,
      ).includes(searchText(search)),
  );
  const selectable = matches.filter((row) => !row.skip_reasons.includes("group_not_copied"));
  const start = clampPageOffset(offset, matches.length, m.pageSize);
  const blockCanBeSelected = [...m.affectedAssignments].every((id) =>
    available.some((row) => row.id === id),
  );
  return (
    <DetailSection title={t("rollover.workloadSelection")}>
      <div className="ui-stack">
        <p>{t("rollover.workloadSelectionHint")}</p>
        <ValueText>
          {t("rollover.workloadCount", { count: selected.length, total: available.length })}
        </ValueText>
        {m.selectionChanged && <p role="status">{t("rollover.selectionChanged")}</p>}
        {m.workloads.length > 0 ? (
          <>
            <div className="ui-form-grid" data-layout="filters">
              <Select
                searchable
                label={t("rollover.sourcePlan")}
                value={plan}
                onValueChange={(value) => {
                  setPlan(value);
                  setOffset(0);
                }}
              >
                <option value="">{t("rollover.allPlans")}</option>
                {m.sourcePlans.map((row) => (
                  <option
                    data-category={t(row.frozen_at ? "rollover.lockedPlans" : "rollover.openPlans")}
                    key={String(row.id)}
                    value={String(row.id)}
                  >
                    {m.plansById.get(String(row.id))}
                  </option>
                ))}
              </Select>
              <Input
                type="search"
                label={t("rollover.findWorkload")}
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setOffset(0);
                }}
              />
            </div>
            <div className="page-actions">
              <NavigationButton
                size="default"
                aria-label={t("rollover.selectMatches")}
                disabled={!selectable.some((row) => !m.selectedAssignments.has(row.id))}
                onClick={() =>
                  m.selectAssignments([
                    ...m.selectedAssignments,
                    ...selectable.map((row) => row.id),
                  ])
                }
              >
                {t("rollover.selectMatches")}
              </NavigationButton>
              <NavigationButton
                size="default"
                aria-label={t("rollover.omitMatches")}
                disabled={!selectable.some((row) => m.selectedAssignments.has(row.id))}
                onClick={() => {
                  const ids = new Set(selectable.map((row) => row.id));
                  m.selectAssignments([...m.selectedAssignments].filter((id) => !ids.has(id)));
                }}
              >
                {t("rollover.omitMatches")}
              </NavigationButton>
            </div>
            {m.affectedAssignments.size > 0 && (
              <div className="ui-stack">
                <ErrorState error={m.error} message={t("rollover.incompleteBlock")} />
                <div className="page-actions">
                  {blockCanBeSelected && (
                    <NavigationButton
                      size="default"
                      aria-label={t("rollover.selectBlock")}
                      onClick={() =>
                        m.selectAssignments([...m.selectedAssignments, ...m.affectedAssignments])
                      }
                    >
                      {t("rollover.selectBlock")}
                    </NavigationButton>
                  )}
                  <NavigationButton
                    size="default"
                    aria-label={t("rollover.omitBlock")}
                    onClick={() =>
                      m.selectAssignments(
                        [...m.selectedAssignments].filter((id) => !m.affectedAssignments.has(id)),
                      )
                    }
                  >
                    {t("rollover.omitBlock")}
                  </NavigationButton>
                </div>
              </div>
            )}
            <ul className="ui-plain-list">
              {matches.slice(0, start + m.pageSize).map((row) => {
                const eligible = !row.skip_reasons.includes("group_not_copied");
                const checked = eligible && m.selectedAssignments.has(row.id);
                const subject = row.subject_name ?? t("rollover.unknownSubject");
                const group = row.group_name ?? t("rollover.unknownGroup");
                const planName =
                  m.plansById.get(m.assignmentPlans.get(row.id) ?? "") ?? t("rollover.unknownPlan");
                const teacher =
                  row.teacher_name ??
                  m.names.get(row.teacher_id) ??
                  t("rollover.unavailableTeacher");
                return (
                  <RecordRow
                    key={row.id}
                    title={
                      <Checkbox
                        name={`assignment:${row.id}`}
                        value={row.id}
                        label={subject}
                        aria-label={t("rollover.selectWorkload", {
                          subject,
                          group,
                          teacher,
                          plan: planName,
                        })}
                        checked={checked}
                        disabled={!eligible}
                        onChange={(event) =>
                          m.selectAssignments(
                            event.target.checked
                              ? [...m.selectedAssignments, row.id]
                              : [...m.selectedAssignments].filter((id) => id !== row.id),
                          )
                        }
                      />
                    }
                  >
                    <ValueGroup>
                      <ValueText>{planName}</ValueText>
                      <ValueText>{group}</ValueText>
                      <ValueText>{teacher}</ValueText>
                    </ValueGroup>
                    <ValueGroup>
                      {row.periods.map((period) => (
                        <ValueText key={period.cycle_week_id}>
                          {t("rollover.workloadPeriods", {
                            week: period.cycle_week_name ?? t("rollover.unknownWeek"),
                            count: period.periods,
                          })}
                        </ValueText>
                      ))}
                    </ValueGroup>
                    {!eligible && (
                      <ValueText tone="warning">{t("rollover.groupNotCopied")}</ValueText>
                    )}
                    {m.affectedAssignments.has(row.id) && (
                      <ValueText tone="warning">{t("rollover.blockMember")}</ValueText>
                    )}
                  </RecordRow>
                );
              })}
            </ul>
            {!matches.length && <EmptyState title={t("rollover.noMatches")} />}
            <MoreRows
              offset={start}
              total={matches.length}
              pageSize={m.pageSize}
              onChange={setOffset}
              label={t("rollover.workloadSelection")}
            />
          </>
        ) : (
          <EmptyState title={t("rollover.noWorkloads")} />
        )}
      </div>
    </DetailSection>
  );
}
