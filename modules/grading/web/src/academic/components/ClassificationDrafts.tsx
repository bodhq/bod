import type { ClassificationDraftRead, GradeRead } from "@bod/api-client";

import {
  Button,
  Checkbox,
  CommandForm,
  DataTable,
  DateText,
  DetailSection,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  NavigationButton,
  Pagination,
  Panel,
  PanelHeader,
  RecordRow,
  Textarea,
  TextContent,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { formatWeight, GradeWeightValue } from "../../assessments/components/GradeWeight";
import { academicQueries, useAcademicActions } from "../api";

export function ClassificationDrafts({ grade }: { grade: GradeRead }) {
  const { t } = useTranslation("grading");
  const query = useQuery(academicQueries.drafts(grade.student_id));
  const [creating, setCreating] = useState(false);
  const [selected, setSelected] = useState<ClassificationDraftRead | null>(null);
  const [offset, setOffset] = useState(0);
  const rows = (query.data ?? []).filter(
    (row) =>
      row.group_id === grade.group_id &&
      row.subject_id === grade.subject_id &&
      row.period_from === grade.period_from &&
      row.period_to === grade.period_to,
  );
  if (creating) return <DraftForm grade={grade} onClose={() => setCreating(false)} />;
  if (selected)
    return (
      <Panel className="ui-stack">
        <PanelHeader
          title={t("academic.valueTitle", { value: selected.proposed_value })}
          actions={
            <NavigationButton size="default" onClick={() => setSelected(null)}>
              {t("academic.backDrafts")}
            </NavigationButton>
          }
        />
        <p>{t("academic.draftHint")}</p>
        <TextContent>{selected.justification}</TextContent>
        <DetailSection title={t("academic.snapshot")}>
          <DataTable
            label={t("academic.sources")}
            rows={selected.source_grades}
            getKey={(row) => String(row.id)}
            columns={[
              { key: "value", label: t("value"), render: (row) => String(row.value ?? "") },
              {
                key: "weight",
                label: t("weight"),
                render: (row) => (row.weight == null ? "" : formatWeight(String(row.weight))),
              },
              {
                key: "date",
                label: t("gradedOn"),
                render: (row) => <DateText value={String(row.graded_on ?? "")} />,
              },
            ]}
          />
        </DetailSection>
      </Panel>
    );
  const start = Math.min(offset, Math.max(0, Math.floor((rows.length - 1) / 20) * 20));
  return (
    <Panel className="ui-stack">
      <PanelHeader
        title={t("academic.drafts")}
        actions={<Button onClick={() => setCreating(true)}>{t("academic.createDraft")}</Button>}
      />
      <p>{t("academic.draftHint")}</p>
      {query.isPending ? (
        <LoadingState />
      ) : query.error ? (
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      ) : !rows.length ? (
        <EmptyState title={t("academic.emptyDrafts")} />
      ) : (
        <ul className="ui-plain-list">
          {rows.slice(start, start + 20).map((row) => (
            <RecordRow
              key={row.id}
              title={t("academic.valueTitle", { value: row.proposed_value })}
              actions={
                <NavigationButton size="default" onClick={() => setSelected(row)}>
                  {t("academic.showSources")}
                </NavigationButton>
              }
            >
              <DateText value={row.created_at} includeTime />
              <TextContent>{row.justification}</TextContent>
            </RecordRow>
          ))}
        </ul>
      )}
      <Pagination
        offset={start}
        pageSize={20}
        count={rows.slice(start, start + 20).length}
        total={rows.length}
        onChange={setOffset}
      />
    </Panel>
  );
}
function DraftForm({ grade, onClose }: { grade: GradeRead; onClose: () => void }) {
  const { t } = useTranslation("grading");
  const query = useQuery(academicQueries.sources(grade));
  const actions = useAcademicActions();
  const [selected, setSelected] = useState<string[]>([]);
  const [value, setValue] = useState("");
  const [reason, setReason] = useState("");
  const [offset, setOffset] = useState(0);
  const rows = (query.data ?? []).filter(
    (row) =>
      row.status === "published" &&
      row.group_id === grade.group_id &&
      row.subject_id === grade.subject_id &&
      row.period_from === grade.period_from &&
      row.period_to === grade.period_to,
  );
  const start = Math.min(offset, Math.max(0, Math.floor((rows.length - 1) / 30) * 30));
  return (
    <CommandForm
      recoverable
      title={t("academic.createDraft")}
      values={{ selected, value, reason }}
      onClose={onClose}
      disabled={
        !query.isSuccess ||
        !selected.length ||
        selected.some((id) => !rows.some((row) => row.id === id)) ||
        selected.length > 200 ||
        !value.trim() ||
        !reason.trim()
      }
      onSubmit={() =>
        actions.draft({
          student_id: grade.student_id,
          group_id: grade.group_id,
          subject_id: grade.subject_id,
          period_from: grade.period_from,
          period_to: grade.period_to,
          proposed_value: value.trim(),
          justification: reason.trim(),
          source_grade_ids: selected,
        })
      }
    >
      <p>{t("academic.draftHint")}</p>
      <Input
        required
        maxLength={100}
        label={t("academic.value")}
        value={value}
        onChange={(e) => setValue(e.target.value)}
      />
      <Textarea
        required
        maxLength={10000}
        label={t("academic.justification")}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
      />
      <DetailSection
        title={t("academic.sources")}
        actions={
          selected.length ? (
            <Button variant="secondary" onClick={() => setSelected([])}>
              {t("academic.clearSources")}
            </Button>
          ) : undefined
        }
      >
        <p>{t("academic.sourceHint")}</p>
        {query.isPending ? (
          <LoadingState />
        ) : query.error ? (
          <ErrorState error={query.error} onRetry={() => query.refetch()} />
        ) : !rows.length ? (
          <EmptyState title={t("academic.noSources")} />
        ) : (
          <>
            <Checkbox
              label={t("academic.selectAll")}
              disabled={rows.length > 200}
              checked={rows.length > 0 && selected.length === rows.length}
              onChange={(e) => setSelected(e.target.checked ? rows.map((row) => row.id) : [])}
            />
            <ul className="ui-plain-list">
              {rows.slice(start, start + 30).map((row) => (
                <RecordRow
                  key={row.id}
                  title={
                    <Checkbox
                      label={row.value}
                      checked={selected.includes(row.id)}
                      disabled={!selected.includes(row.id) && selected.length >= 200}
                      onChange={(e) =>
                        setSelected((ids) =>
                          e.target.checked
                            ? [...new Set([...ids, row.id])]
                            : ids.filter((id) => id !== row.id),
                        )
                      }
                    />
                  }
                >
                  <DateText value={row.graded_on} />
                  <p>
                    <GradeWeightValue weight={row.weight} />
                  </p>
                </RecordRow>
              ))}
            </ul>
            <Pagination
              offset={start}
              pageSize={30}
              count={rows.slice(start, start + 30).length}
              total={rows.length}
              onChange={setOffset}
            />
          </>
        )}
      </DetailSection>
    </CommandForm>
  );
}
