import type { ClassificationScope } from "@bod/api-client";
import type { ReactNode } from "react";

import {
  addDays,
  Button,
  DateRangePicker,
  DateText,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  ModuleLayout,
  NavigationButton,
  Panel,
  PanelHeader,
  RecordRow,
  textMatcher,
  usePermissions,
  useTranslation,
  ValueText,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { useGradebook, useGradeIdentities } from "../../gradebook/hooks/useGradebook";
import { BookCourse } from "../../teaching/components/BookCourse";
import { type GradePeriod, useTeachingBook } from "../../teaching/hooks/useTeachingBook";
import { classificationQueries } from "../api";
import { Closure, ClosureDetail } from "../components/Closure";
import { DecisionEditor, DecisionHistory } from "../components/Decisions";

export function ClassificationView({ navigation }: { navigation: ReactNode }) {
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
    <ModuleLayout title={t("pageTitle")} navigation={navigation}>
      <Panel className="ui-stack">
        <PanelHeader title={t("classification")} description={t("classificationHint")} />
        <div className="grading-scope" data-teacher={model.teacher}>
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
        </div>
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
    </ModuleLayout>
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
  const { t } = useTranslation("grading");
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
  const raw = new Map((roster.data ?? []).map((row) => [row.student_id, row.name]));
  for (const row of records)
    if (!raw.has(row.student_id))
      raw.set(row.student_id, row.student_name || fallbackNames(row.student_id));
  const ids = [...raw.keys()];
  const { studentLabel } = useGradeIdentities(ids, (id) => raw.get(id) ?? fallbackNames(id));
  const names = new Map(ids.map((id) => [id, studentLabel(id)]));
  const closureId = closedId || records.find((row) => !!row.closure_id)?.closure_id;
  const matchesText = textMatcher(search);
  const rows = [...names].filter(([, name]) => matchesText(name));
  const current = latest.get(student);
  const canEdit = closureId
    ? can("grading.classification.correct")
    : can("grading.classification.decide") || can("grading.classification.correct");
  const back = () => {
    edit(false);
    select("");
  };
  if (receipt && canClose) return <ClosureDetail id={receipt} onClose={() => setReceipt("")} />;
  if (closing && canClose)
    return (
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
    );
  const who = names.get(student);
  if (student && who) {
    const target = { ...scope, student_id: student };
    if (editing && canEdit)
      return (
        <DecisionEditor
          scope={target}
          student={who}
          previous={current}
          closed={!!closureId}
          onClose={() => edit(false)}
          onSaved={() => edit(false)}
        />
      );
    return (
      <Panel className="ui-stack">
        <PanelHeader
          title={who}
          actions={
            <>
              <NavigationButton size="default" onClick={back}>
                {t("back")}
              </NavigationButton>
              {canEdit && (
                <Button disabled={decisions.isFetching} onClick={() => edit(true)}>
                  {t(current || closureId ? "changeResult" : "recordResult")}
                </Button>
              )}
            </>
          }
        />
        <DecisionHistory scope={target} staff onClosure={canClose ? setReceipt : undefined} />
      </Panel>
    );
  }
  return (
    <Panel className="ui-stack">
      <PanelHeader
        title={t("periodResults")}
        actions={
          canClose && (
            <Button
              variant="secondary"
              onClick={() => (closureId ? setReceipt(closureId) : close(true))}
            >
              {t(closureId ? "showClosure" : "checkClosure")}
            </Button>
          )
        }
      />
      {roster.error && <ErrorState error={roster.error} onRetry={roster.refetch} />}
      {decisions.error ? (
        <ErrorState error={decisions.error} onRetry={decisions.refetch} />
      ) : decisions.isPending || roster.isLoading ? (
        <LoadingState />
      ) : (
        <>
          <Input
            type="search"
            label={t("findStudent")}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          {!rows.length ? (
            <EmptyState title={t("noStudent")} />
          ) : (
            <ul className="ui-plain-list">
              {rows.map(([id, name]) => {
                const item = latest.get(id);
                return (
                  <RecordRow
                    key={id}
                    title={name}
                    actions={
                      <Button
                        variant="secondary"
                        onClick={() => {
                          select(id);
                          edit(!item && canEdit);
                        }}
                      >
                        {t(!item && canEdit ? "recordResult" : "open")}
                      </Button>
                    }
                  >
                    {item ? (
                      <>
                        <ValueText>{item.value}</ValueText> <DateText value={item.decided_at} />
                      </>
                    ) : (
                      <ValueText tone="warning">{t("noDecision")}</ValueText>
                    )}
                  </RecordRow>
                );
              })}
            </ul>
          )}
        </>
      )}
    </Panel>
  );
}
