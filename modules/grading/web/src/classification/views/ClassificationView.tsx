import type { ClassificationScope } from "@bod/api-client";

import {
  addDays,
  Badge,
  Button,
  ChoiceGroup,
  DateRangePicker,
  DateText,
  Dialog,
  EmptyState,
  ErrorState,
  FormGrid,
  Input,
  LoadingState,
  Panel,
  PanelHeader,
  PanelToolbar,
  RecordRow,
  Stack,
  textMatcher,
  usePermissions,
  useTranslation,
  ValueGroup,
  ValueText,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { useGradebook, useGradeIdentities } from "../../gradebook/hooks/useGradebook";
import { BookCourse } from "../../teaching/components/BookCourse";
import { type GradePeriod, useTeachingBook } from "../../teaching/hooks/useTeachingBook";
import { RosterProgress } from "../../workspace/components/RosterProgress";
import { classificationQueries } from "../api";
import { Closure, ClosureDetail } from "../components/Closure";
import { DecisionEditor, DecisionHistory } from "../components/Decisions";
import { formatAverage } from "../components/Review";

export function ClassificationView() {
  const { t } = useTranslation("grading");
  const can = usePermissions();
  const { query } = useGradebook(can("grading.manage") || can("grading.write"));
  const [search, setSearch] = useState("");
  const model = useTeachingBook(query.data ?? [], search, setSearch);
  const { selectedGroup, selectedSubject } = model;
  const [custom, setPeriod] = useState<GradePeriod>();
  const [locked, setLocked] = useState(false);
  const period = custom ?? model.period ?? { from: "", to: "" };
  const valid =
    selectedGroup && selectedSubject && period.from && period.to && period.to >= period.from;
  const scope = {
    group_id: selectedGroup,
    subject_id: selectedSubject,
    period_from: period.from,
    period_to: period.to ? addDays(period.to, 1) : "",
  };
  return (
    <>
      <Panel stack>
        <PanelHeader
          variant="page"
          title={t("classification")}
          description={t("classificationHint")}
        />
        <FormGrid layout="filters">
          <BookCourse
            busy={locked}
            model={{
              ...model,
              changeCourse: (group, subject) => {
                setPeriod(undefined);
                model.changeCourse(group, subject);
              },
            }}
          />
          <DateRangePicker
            disabled={locked}
            label={t("period")}
            value={period}
            onChange={(dates) => setPeriod({ from: dates.from, to: dates.to })}
          />
        </FormGrid>
        {query.error && <ErrorState error={query.error} onRetry={query.refetch} />}
      </Panel>
      {model.loading || query.isLoading ? (
        <LoadingState />
      ) : valid ? (
        <CourseResults
          key={JSON.stringify(scope)}
          scope={scope}
          search={search}
          setSearch={setSearch}
          fallbackNames={model.studentName}
          setLocked={setLocked}
        />
      ) : (
        <Panel>
          <EmptyState title={t("chooseClassificationScope")} />
        </Panel>
      )}
    </>
  );
}

function CourseResults({
  scope,
  search,
  setSearch,
  fallbackNames,
  setLocked,
}: {
  scope: ClassificationScope;
  search: string;
  setSearch: (value: string) => void;
  fallbackNames: (id: string) => string;
  setLocked: (locked: boolean) => void;
}) {
  const { t, i18n } = useTranslation("grading");
  const can = usePermissions();
  const canClose = can("grading.classification.close");
  const showRoster = can("grading.manage") || can("grading.write");
  const roster = useQuery(classificationQueries.roster(scope, showRoster));
  const decisions = useQuery(classificationQueries.decisions(scope));
  const [student, select] = useState("");
  const [editing, setEditing] = useState(false);
  const [closing, setClosing] = useState(false);
  function edit(value: boolean) {
    setEditing(value);
    setLocked(value);
  }
  function close(value: boolean) {
    setClosing(value);
    setLocked(value);
  }
  const [receipt, setReceipt] = useState("");
  const [closedId, setClosedId] = useState("");
  const records = decisions.data ?? [];
  const latest = new Map(records.map((row) => [row.student_id, row]));
  const summaries = new Map(
    (roster.data ?? []).map((row) => [row.student_id, row.classification_summary]),
  );
  const raw = new Map((roster.data ?? []).map((row) => [row.student_id, row.name]));
  for (const row of records)
    if (!raw.has(row.student_id))
      raw.set(row.student_id, row.student_name || fallbackNames(row.student_id));
  const ids = [...raw.keys()];
  const { studentLabel } = useGradeIdentities(ids, (id) => raw.get(id) ?? fallbackNames(id));
  const names = new Map(ids.map((id) => [id, studentLabel(id)]));
  const closureId = closedId || records.find((row) => !!row.closure_id)?.closure_id;
  const matchesText = textMatcher(search);
  const [filter, setFilter] = useState("all");
  const rows = [...names].filter(
    ([id, name]) => matchesText(name) && (filter === "all" || !latest.has(id)),
  );
  const completed = ids.filter((id) => latest.has(id)).length;
  const current = latest.get(student);
  const canEdit = closureId
    ? can("grading.classification.correct")
    : can("grading.classification.decide") || can("grading.classification.correct");
  const back = () => {
    edit(false);
    select("");
  };
  const who = names.get(student);
  const target = { ...scope, student_id: student };
  const closureAction = canClose && (
    <Button variant="secondary" onClick={() => (closureId ? setReceipt(closureId) : close(true))}>
      {t(closureId ? "showClosure" : "checkClosure")}
    </Button>
  );

  return (
    <Panel stack>
      {closing && canClose ? (
        <Closure
          scope={scope}
          names={names}
          onClose={() => close(false)}
          onSaved={(id) => {
            setClosedId(id);
            setReceipt(id);
            close(false);
          }}
        />
      ) : student && who ? (
        editing && canEdit ? (
          <DecisionEditor
            scope={target}
            student={who}
            previous={current}
            summary={summaries.get(student)}
            closed={!!closureId}
            onClose={current ? () => edit(false) : back}
            onSaved={() => edit(false)}
          />
        ) : (
          <Dialog open showCancel size={current ? "wide" : "standard"} title={who} onClose={back}>
            <Stack spacing="compact">
              {canEdit && (
                <Button disabled={decisions.isFetching} onClick={() => edit(true)}>
                  {t(current || closureId ? "changeResult" : "recordResult")}
                </Button>
              )}
              <DecisionHistory scope={target} staff onClosure={canClose ? setReceipt : undefined} />
            </Stack>
          </Dialog>
        )
      ) : null}

      {receipt && canClose && (
        <Dialog
          open
          showCancel
          size="wide"
          title={t("closedPeriod")}
          onClose={() => setReceipt("")}
        >
          <ClosureDetail id={receipt} />
        </Dialog>
      )}
      <div className="grading-result-summary">
        {ids.length > 0 && !roster.isLoading && !decisions.isPending && !decisions.error ? (
          <RosterProgress
            done={completed}
            total={ids.length}
            label={t("decisionProgress", { done: completed, total: ids.length })}
          />
        ) : (
          <strong>{t("periodResults")}</strong>
        )}
      </div>
      <PanelToolbar align="end">
        <Input
          type="search"
          disabled={decisions.isPending || roster.isLoading || !!decisions.error}
          label={t("findStudent")}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <ChoiceGroup
          disabled={decisions.isPending || roster.isLoading || !!decisions.error}
          stretch={false}
          label={t("periodResults")}
          variant="filter"
          layout="grid"
          value={filter}
          onChange={setFilter}
          options={[
            { value: "all", label: t("rosterCount", { count: ids.length }) },
            {
              value: "pending",
              label: t("pendingResults", { count: ids.length - completed }),
            },
          ]}
        />
        {closureAction}
      </PanelToolbar>
      {roster.error && <ErrorState error={roster.error} onRetry={roster.refetch} />}
      {decisions.error ? (
        <ErrorState error={decisions.error} onRetry={decisions.refetch} />
      ) : decisions.isPending || roster.isLoading ? (
        <LoadingState />
      ) : !rows.length ? (
        <EmptyState title={t("noStudent")} />
      ) : (
        <ul className="ui-plain-list grading-records">
          {rows.map(([id, name]) => {
            const item = latest.get(id);
            const summary = summaries.get(id);
            return (
              <RecordRow
                key={id}
                title={name}
                badge={
                  <>
                    {summary && (
                      <ValueText tone="neutral">
                        {summary.average == null
                          ? t("noDecisionAverage")
                          : t("currentAverage", {
                              value: formatAverage(summary.average, i18n.language),
                            })}
                      </ValueText>
                    )}
                    <Badge variant="plain" kind="status" tone={item ? "success" : "neutral"}>
                      {item ? item.value : t("noDecision")}
                    </Badge>
                  </>
                }
                open={{
                  label: t(!item && canEdit ? "recordResult" : "open"),
                  onClick: () => {
                    select(id);
                    edit(!item && canEdit);
                  },
                }}
              >
                {item && (
                  <ValueGroup>
                    <DateText value={item.decided_at} />
                  </ValueGroup>
                )}
              </RecordRow>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
