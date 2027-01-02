import type { ClassbookEntriesRead } from "@bod/api-client";

import { zLinkActualLesson, zLinkExtraLesson } from "@bod/api-client/zod.gen";
import {
  Button,
  ChoiceGroup,
  CommandForm,
  DateText,
  EmptyState,
  ErrorState,
  LoadingState,
  Textarea,
  usePermissions,
  useTranslation,
  ValueText,
} from "@bod/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { getLinkCandidates, useLinkLesson } from "../api";

export function LinkLessonButton({
  entry,
  disabled,
  onLinked,
}: {
  entry: ClassbookEntriesRead;
  disabled: boolean;
  onLinked: (row: ClassbookEntriesRead) => void;
}) {
  const { t } = useTranslation("classbook");
  const can = usePermissions();
  const [open, setOpen] = useState(false);
  if (
    entry.lesson_occurrence_id ||
    entry.extra_lesson_id ||
    !can("classbook.write") ||
    !can("timetable.read") ||
    (entry.status === "signed" && !can("classbook.correct"))
  )
    return null;
  return (
    <>
      <Button variant="secondary" disabled={disabled} onClick={() => setOpen(true)}>
        {t("linking.open")}
      </Button>
      {open && <LinkLessonForm entry={entry} onLinked={onLinked} onClose={() => setOpen(false)} />}
    </>
  );
}

function LinkLessonForm({
  entry,
  onClose,
  onLinked,
}: {
  entry: ClassbookEntriesRead;
  onClose: () => void;
  onLinked: (row: ClassbookEntriesRead) => void;
}) {
  const { t } = useTranslation("classbook");
  const link = useLinkLesson();
  const [v, set] = useState({ target: "", reason: "" });
  const query = useQuery({
    queryKey: ["classbook", "link-candidates", entry.id, entry.updated_at],
    queryFn: ({ signal }) => getLinkCandidates(entry, signal),
    gcTime: 0,
  });
  const target = query.data?.find((row) => row.id === v.target);
  return (
    <CommandForm
      presentation="dialog"
      title={t("linking.open")}
      values={v}
      onClose={onClose}
      onSaved={(result) => {
        onLinked(result as ClassbookEntriesRead);
        onClose();
      }}
      disabled={!target || !v.reason.trim() || query.isFetching || query.isError}
      submitLabel={t("linking.confirm")}
      onSubmit={() =>
        target ? link(entry, target, v.reason) : Promise.reject(new Error(t("linking.empty")))
      }
    >
      <p className="panel-description">{t("linking.hint")}</p>
      {query.isPending ? (
        <LoadingState />
      ) : query.error ? (
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      ) : !query.data.length ? (
        <EmptyState title={t("linking.empty")} description={t("linking.emptyHint")} />
      ) : (
        <ChoiceGroup
          label={t("linking.target")}
          value={v.target}
          onChange={(target) => set({ ...v, target })}
          layout="list"
          options={query.data.map((row) => ({
            value: row.id,
            label: t(row.kind === "extra" ? "linking.extra" : "linking.scheduled"),
            content: (
              <span className="journal-lesson-label">
                <strong>
                  {row.subject}, {row.group}
                </strong>
                <ValueText kind="person">{row.teacher}</ValueText>
                <span>
                  {t(row.kind === "extra" ? "linking.extra" : "linking.scheduled")}{" "}
                  <DateText value={row.starts} includeTime />
                  {row.room ? `, ${row.room}` : ""}
                </span>
              </span>
            ),
          }))}
        />
      )}
      {!!query.data?.length && (
        <Textarea
          required
          label={t("linking.reason")}
          description={t("copy.reasonAudit")}
          value={v.reason}
          maxLength={
            (target?.kind === "extra" ? zLinkExtraLesson : zLinkActualLesson).shape
              .correction_reason.maxLength ?? undefined
          }
          onChange={(event) => set({ ...v, reason: event.target.value })}
        />
      )}
    </CommandForm>
  );
}
