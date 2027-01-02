import type { GradeRead } from "@bod/api-client";
import type { AttemptGradingProps } from "@bod/assignments";

import { zUnlinkAssignmentAttempt } from "@bod/api-client/zod.gen";
import {
  Badge,
  CommandForm,
  clampPageOffset,
  DateText,
  DetailList,
  Dialog,
  EmptyState,
  ErrorState,
  FormNavigation,
  LoadingState,
  MoreRows,
  Panel,
  PanelHeader,
  RecordRow,
  RowActions,
  Select,
  Textarea,
  useFormNavigation,
  usePermissions,
  useTranslation,
  ValueGroup,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight } from "lucide-react";
import { useEffect, useState } from "react";

import { GradeWeightValue } from "../../assessments/components/GradeWeight";
import { GradePreview } from "../../gradebook/components/GradePreview";
import { attemptGradeQueries, useAttemptLinkActions } from "../api";
import { AssignmentGradeDetail } from "./AssignmentGradeDetail";
import { AttemptGradebook } from "./AttemptGradebook";
import { AttemptGradeEntry } from "./AttemptGradeEntry";

export function AttemptGradeLinks(props: AttemptGradingProps) {
  const { t } = useTranslation("grading");
  const grades = useQuery(attemptGradeQueries.grades(props));
  const can = usePermissions();
  const [adding, setAdding] = useState<"new" | "existing" | null>(null),
    [offset, setOffset] = useState(0);
  const [book, setBook] = useState(false);
  const [removing, setRemoving] = useState<GradeRead | null>(null);
  const editing = !!adding || !!removing;
  useEffect(() => {
    props.onEditingChange(editing);
    return () => props.onEditingChange(false);
  }, [editing, props.onEditingChange]);
  const start = clampPageOffset(offset, props.gradeIds.length, 20);
  const create = {
    label: t("newGrade"),
    onClick: () => setAdding("new"),
    disabled: grades.isPending || editing,
  };
  const existing = {
    label: t("attemptLinks.existing"),
    onClick: () => setAdding("existing"),
    disabled: editing,
  };
  const hasGrades = props.gradeIds.length > 0;
  const single =
    props.gradeIds.length === 1
      ? grades.data?.find((row) => row.id === props.gradeIds[0])
      : undefined;
  return (
    <Panel stack>
      <div className="grading-attempt-line">
        <PanelHeader title={t("attemptLinks.title")} />
        <RowActions
          label={t("attemptLinks.title")}
          primary={hasGrades ? undefined : can("grading.write") ? create : existing}
          actions={[
            ...(hasGrades && can("grading.write") ? [create] : []),
            ...(hasGrades || can("grading.write") ? [existing] : []),
            {
              label: t("attemptLinks.openGradebook"),
              onClick: () => setBook(true),
              disabled: editing,
            },
            ...(single?.status === "draft"
              ? [
                  {
                    label: t("attemptLinks.remove"),
                    tone: "danger" as const,
                    onClick: () => setRemoving(single),
                  },
                ]
              : []),
          ]}
        />
      </div>
      {adding === "new" && (
        <FormNavigation>
          <NewGrade context={props} grades={grades.data ?? []} onClose={() => setAdding(null)} />
        </FormNavigation>
      )}
      {adding === "existing" && <LinkForm context={props} onClose={() => setAdding(null)} />}
      {book && (
        <Dialog open showCancel title={t("gradebook")} onClose={() => setBook(false)}>
          {grades.isPending ? (
            <LoadingState />
          ) : grades.error ? (
            <ErrorState error={grades.error} onRetry={grades.refetch} />
          ) : (
            <AttemptGradebook grades={grades.data} />
          )}
        </Dialog>
      )}

      {grades.isPending ? (
        <LoadingState />
      ) : grades.error ? (
        <ErrorState error={grades.error} onRetry={() => grades.refetch()} />
      ) : !props.gradeIds.length ? null : (
        <ul className="ui-plain-list">
          {props.gradeIds.slice(0, start + 20).map((id) => {
            const grade = grades.data?.find((row) => row.id === id);
            return grade ? (
              <LinkedGrade key={id} grade={grade} onRemove={single ? undefined : setRemoving} />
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

function NewGrade(props: Parameters<typeof AttemptGradeEntry>[0]) {
  const { t } = useTranslation("grading");
  const navigate = useFormNavigation();
  return (
    <Dialog open title={t("newGrade")} onClose={() => navigate(props.onClose)}>
      <AttemptGradeEntry {...props} />
    </Dialog>
  );
}

function LinkedGrade({
  grade,
  onRemove,
}: {
  grade: GradeRead;
  onRemove?: (grade: GradeRead) => void;
}) {
  const { t } = useTranslation("grading");
  const [open, setOpen] = useState(false);
  const draft = grade.status === "draft";
  return (
    <li className="grading-identity">
      <div className="grading-attempt-line">
        <GradePreview grade={grade} variant="row" onOpen={() => setOpen(true)}>
          <ValueGroup>
            <strong>{t("gradeValue", { value: grade.value })}</strong>
            <Badge kind="status">{t(grade.status)}</Badge>
            <DateText value={grade.graded_on} />
            <GradeWeightValue
              weight={grade.weight}
              unmapped={grade.scale_values?.[grade.value] == null}
            />
            <ChevronRight size={16} aria-hidden="true" />
          </ValueGroup>
        </GradePreview>
        {draft && onRemove && (
          <RowActions
            label={t("gradeValue", { value: grade.value })}
            actions={[
              { label: t("attemptLinks.remove"), tone: "danger", onClick: () => onRemove(grade) },
            ]}
          />
        )}
      </div>
      {draft && <small>{t("attemptLinks.hint")}</small>}
      {open && <AssignmentGradeDetail id={grade.id} onClose={() => setOpen(false)} />}
    </li>
  );
}

function LinkForm({ context, onClose }: { context: AttemptGradingProps; onClose: () => void }) {
  const { t, i18n } = useTranslation("grading"),
    query = useQuery(attemptGradeQueries.grades(context));
  const [selected, setSelected] = useState("");
  const link = useQuery(attemptGradeQueries.link(selected));
  const send = useAttemptLinkActions();
  const candidates = (query.data ?? []).filter(
    (row) => row.status === "draft" && !context.gradeIds.includes(row.id),
  );
  const grade = candidates.find((row) => row.id === selected);
  return (
    <CommandForm
      recoverable
      presentation="dialog"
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
        maxLength={zUnlinkAssignmentAttempt.shape.reason.maxLength ?? undefined}
        label={t("reason")}
        value={reason}
        onChange={(event) => setReason(event.target.value)}
      />
    </CommandForm>
  );
}
