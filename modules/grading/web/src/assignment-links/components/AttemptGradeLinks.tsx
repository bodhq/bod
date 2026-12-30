import type { GradeRead } from "@bod/api-client";
import type { AttemptGradingProps } from "@bod/assignments";

import {
  Badge,
  Button,
  CommandForm,
  clampPageOffset,
  DateText,
  DetailList,
  EmptyState,
  ErrorState,
  LoadingState,
  MoreRows,
  NavigationLink,
  Panel,
  PanelHeader,
  RecordRow,
  Select,
  Textarea,
  usePermissions,
  useTranslation,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { GradeWeightValue } from "../../assessments/components/GradeWeight";
import { attemptGradeQueries, useAttemptLinkActions } from "../api";
import { attemptGradebookUrl } from "../navigation";
import { AttemptGradeEntry } from "./AttemptGradeEntry";

export function AttemptGradeLinks(props: AttemptGradingProps) {
  const { t } = useTranslation("grading");
  const grades = useQuery(attemptGradeQueries.grades(props));
  const can = usePermissions();
  const [adding, setAdding] = useState<"new" | "existing" | null>(null),
    [offset, setOffset] = useState(0);
  const [removing, setRemoving] = useState<GradeRead | null>(null);
  const editing = !!adding || !!removing;
  useEffect(() => {
    props.onEditingChange(editing);
    return () => props.onEditingChange(false);
  }, [editing, props.onEditingChange]);
  const start = clampPageOffset(offset, props.gradeIds.length, 20);
  if (adding === "new")
    return (
      <AttemptGradeEntry
        context={props}
        grades={grades.data ?? []}
        onClose={() => setAdding(null)}
      />
    );
  if (adding) return <LinkForm context={props} onClose={() => setAdding(null)} />;
  return (
    <Panel stack>
      <PanelHeader
        title={t("attemptLinks.title")}
        actions={
          <>
            {can("grading.write") && (
              <Button onClick={() => setAdding("new")} disabled={grades.isPending || !!removing}>
                {t("newGrade")}
              </Button>
            )}
            <Button variant="secondary" disabled={!!removing} onClick={() => setAdding("existing")}>
              {t("attemptLinks.existing")}
            </Button>
            <NavigationLink href={attemptGradebookUrl(props)}>
              {t("attemptLinks.openGradebook")}
            </NavigationLink>
          </>
        }
      />
      <p>{t("attemptLinks.hint")}</p>
      {grades.isPending ? (
        <LoadingState />
      ) : grades.error ? (
        <ErrorState error={grades.error} onRetry={() => grades.refetch()} />
      ) : !props.gradeIds.length ? (
        <EmptyState title={t("attemptLinks.empty")} />
      ) : (
        <ul className="ui-plain-list">
          {props.gradeIds.slice(0, start + 20).map((id) => {
            const grade = grades.data?.find((row) => row.id === id);
            return grade ? (
              <LinkedGrade key={id} grade={grade} onRemove={setRemoving} />
            ) : (
              <RecordRow key={id} title={t("attemptLinks.unavailable")} />
            );
          })}
        </ul>
      )}
      {removing && (
        <UnlinkForm
          grade={grades.data?.find((row) => row.id === removing.id) ?? removing}
          attempt={props.attemptId}
          onClose={() => setRemoving(null)}
        />
      )}
      <MoreRows offset={start} pageSize={20} total={props.gradeIds.length} onChange={setOffset} />
    </Panel>
  );
}

function LinkedGrade({
  grade,
  onRemove,
}: {
  grade: GradeRead;
  onRemove: (grade: GradeRead) => void;
}) {
  const { t } = useTranslation("grading");
  return (
    <RecordRow
      title={t("gradeValue", { value: grade.value })}
      actions={
        grade.status === "draft" && (
          <Button variant="secondary" tone="danger" onClick={() => onRemove(grade)}>
            {t("attemptLinks.remove")}
          </Button>
        )
      }
    >
      <DetailList
        layout="rows"
        items={[
          { key: "date", label: t("gradedOn"), value: <DateText value={grade.graded_on} /> },
          {
            key: "state",
            label: t("status"),
            value: <Badge kind="status">{t(grade.status)}</Badge>,
          },
          {
            key: "weight",
            label: t("weight"),
            value: (
              <GradeWeightValue
                weight={grade.weight}
                unmapped={grade.scale_values?.[grade.value] == null}
              />
            ),
          },
        ]}
      />
      {grade.comment && <p>{grade.comment}</p>}
    </RecordRow>
  );
}

function LinkForm({ context, onClose }: { context: AttemptGradingProps; onClose: () => void }) {
  const { t, i18n } = useTranslation("grading"),
    query = useQuery(attemptGradeQueries.grades(context));
  const [selected, setSelected] = useState("");
  const link = useQuery(attemptGradeQueries.link(selected));
  const send = useAttemptLinkActions();
  const candidates = (query.data ?? []).filter((row) => row.status === "draft");
  const grade = candidates.find((row) => row.id === selected);
  return (
    <CommandForm
      recoverable
      title={t("attemptLinks.add")}
      submitLabel={t("attemptLinks.add")}
      values={selected}
      onClose={onClose}
      disabled={!grade || !link.isSuccess || !!link.data}
      onSubmit={() =>
        grade
          ? send(grade, context.attemptId)
          : Promise.reject(new Error(t("attemptLinks.noSelection")))
      }
    >
      <p>{t("attemptLinks.selectHint")}</p>
      {query.isPending ? (
        <LoadingState />
      ) : query.error ? (
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      ) : !candidates.length ? (
        <EmptyState title={t("attemptLinks.noDrafts")} />
      ) : (
        <Select
          searchable
          label={t("attemptLinks.select")}
          value={selected}
          onValueChange={setSelected}
        >
          <option value="">{t("attemptLinks.choose")}</option>
          {candidates.map((row) => (
            <option key={row.id} value={row.id}>
              {t("attemptLinks.choice", {
                value: row.value,
                date: new Intl.DateTimeFormat(i18n.language).format(
                  new Date(`${row.graded_on}T12:00:00`),
                ),
              })}
            </option>
          ))}
        </Select>
      )}
      {selected &&
        (link.isPending ? (
          <LoadingState layout="inline" />
        ) : link.error ? (
          <ErrorState error={link.error} onRetry={() => link.refetch()} />
        ) : link.data ? (
          <p role="status">
            {t(
              link.data.attempt_id === context.attemptId
                ? "attemptLinks.alreadyHere"
                : "attemptLinks.alreadyElsewhere",
            )}
          </p>
        ) : null)}
      {grade && (
        <DetailList
          items={[
            { key: "from", label: t("periodFrom"), value: <DateText value={grade.period_from} /> },
            { key: "to", label: t("periodTo"), value: <DateText value={grade.period_to} /> },
          ]}
        />
      )}
    </CommandForm>
  );
}

function UnlinkForm({
  grade,
  attempt,
  onClose,
}: {
  grade: GradeRead;
  attempt: string;
  onClose: () => void;
}) {
  const { t } = useTranslation("grading"),
    send = useAttemptLinkActions();
  const [reason, setReason] = useState("");
  return (
    <CommandForm
      recoverable
      presentation="dialog"
      title={t("attemptLinks.remove")}
      submitLabel={t("attemptLinks.remove")}
      submitTone="danger"
      values={reason}
      onClose={onClose}
      disabled={!reason.trim() || grade.status !== "draft"}
      onSubmit={() => send(grade, attempt, reason.trim())}
    >
      <DetailList
        layout="summary"
        items={[
          { key: "mark", label: t("value"), value: grade.value },
          { key: "date", label: t("gradedOn"), value: <DateText value={grade.graded_on} /> },
        ]}
      />
      <p>{t("attemptLinks.removeHint")}</p>
      <Textarea
        required
        maxLength={10000}
        label={t("reason")}
        value={reason}
        onChange={(event) => setReason(event.target.value)}
      />
    </CommandForm>
  );
}
