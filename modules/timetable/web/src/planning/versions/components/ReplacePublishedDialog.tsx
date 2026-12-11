import type { VersionOverview } from "@bod/api-client";

import {
  Button,
  Checkbox,
  DatePicker,
  DateText,
  DetailList,
  DetailSection,
  Dialog,
  EmptyState,
  ErrorState,
  FormActions,
  LoadingState,
  Pagination,
  Select,
  useDiscardChanges,
  useTranslation,
  useUnsavedChanges,
} from "@bod/core";
import { useState } from "react";

import { publicationTitle } from "../publication";
import { useReplacement } from "../useReplacement";

export function ReplacePublishedButton({ overview }: { overview: VersionOverview }) {
  const { t } = useTranslation("timetable");
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>{t("replacement.open")}</Button>
      {open && <ReplacePublishedDialog overview={overview} onClose={() => setOpen(false)} />}
    </>
  );
}
function ReplacePublishedDialog({
  overview,
  onClose,
}: {
  overview: VersionOverview;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation("timetable");
  const m = useReplacement(overview, onClose);
  const p = m.preview.data;
  const close = useDiscardChanges(m.dirty, m.save.isPending, onClose);
  useUnsavedChanges(m.dirty && !m.save.isSuccess);
  const timeFormatter = new Intl.DateTimeFormat(i18n.resolvedLanguage, {
    timeZone: overview.plan.timezone,
    hour: "2-digit",
    minute: "2-digit",
  });
  const lessonName = (row: {
    group_id: string;
    subject_id: string;
    teacher_id: string;
    room_id: string | null;
    starts_at: string;
    ends_at: string;
  }) => {
    const assignment = overview.assignments.find(
      (item) => item.group_id === row.group_id && item.subject_id === row.subject_id,
    );

    return t("replacement.lesson", {
      subject: assignment?.subject_name ?? t("copy.subject"),
      group: assignment?.group_name ?? t("copy.group"),
      time: `${timeFormatter.format(new Date(row.starts_at))}–${timeFormatter.format(new Date(row.ends_at))}`,
    });
  };
  return (
    <Dialog
      open
      size="wide"
      title={t("replacement.open")}
      description={t("replacement.hint")}
      onClose={close}
      busy={m.save.isPending}
    >
      <div className="ui-stack">
        {m.plans.isLoading || m.versions.isLoading ? (
          <LoadingState />
        ) : m.plans.error || m.versions.error ? (
          <ErrorState error={m.plans.error ?? m.versions.error} />
        ) : !m.choices.length ? (
          <EmptyState title={t("replacement.empty")} />
        ) : (
          <>
            <Select
              label={t("replacement.original")}
              value={String(m.original?.id ?? "")}
              onValueChange={m.setOriginal}
              disabled={m.save.isPending}
            >
              {m.choices.map((item) => (
                <option key={String(item.id)} value={String(item.id)}>
                  {String(item.name)}
                </option>
              ))}
            </Select>
            {m.preview.isPending ? (
              <LoadingState />
            ) : m.preview.isError ? (
              <ErrorState error={m.preview.error} onRetry={m.preview.refetch} />
            ) : (
              p && (
                <>
                  <DetailList
                    items={[
                      { key: "old", label: t("replacement.original"), value: p.original.name },
                      { key: "new", label: t("replacement.new"), value: p.replacement.name },
                      {
                        key: "from",
                        label: t("version.from"),
                        value: <DateText value={p.affected_from} />,
                      },
                      {
                        key: "to",
                        label: t("version.to"),
                        value: <DateText value={p.affected_to} />,
                      },
                      {
                        key: "transfers",
                        label: t("replacement.transfers"),
                        value: p.occurrence_transfers.length,
                      },
                      {
                        key: "retirements",
                        label: t("replacement.retirements"),
                        value: p.retired_lessons.length,
                      },
                    ]}
                  />
                  {!!m.requiredIds.length && (
                    <DetailSection title={t("replacement.mapping")}>
                      <p>{t("replacement.mappingHint")}</p>
                      {m.requiredIds.slice(m.offset, m.offset + 10).map((id) => {
                        const before = p.replaced_lessons.find(
                          (item) => item.lesson_occurrence_id === id,
                        );
                        const mapping = m.mappings.find((item) => item.lesson_occurrence_id === id);
                        const candidate = p.mapping_candidates.find(
                          (item) => item.lesson_occurrence_id === id,
                        );
                        const day =
                          m.targetDates[id] ??
                          mapping?.scheduled_date ??
                          candidate?.scheduled_date ??
                          before?.scheduled_date ??
                          p.affected_from;
                        const options = p.replacement_lessons.filter(
                          (item) =>
                            item.scheduled_date === day &&
                            (!before ||
                              (item.group_id === before.group_id &&
                                item.subject_id === before.subject_id)) &&
                            (candidate?.scheduled_date !== day ||
                              !candidate?.timetable_entry_ids.length ||
                              candidate.timetable_entry_ids.includes(item.timetable_entry_id)),
                        );
                        return (
                          <div className="ui-stack" key={id}>
                            <p>
                              {before ? lessonName(before) : t("replacement.mapping")}{" "}
                              <DateText value={before?.starts_at ?? day} />
                            </p>
                            {candidate?.other_dates_available && (
                              <DatePicker
                                required
                                label={t("replacement.targetDate")}
                                value={day}
                                onChange={(value) => m.setTargetDate(id, value)}
                                disabled={m.save.isPending}
                              />
                            )}
                            <Select
                              label={t("replacement.targetLesson")}
                              value={
                                m.retired.includes(id)
                                  ? "retire"
                                  : (mapping?.timetable_entry_id ?? "")
                              }
                              onValueChange={(value) => m.choose(id, value, day)}
                              disabled={m.save.isPending}
                            >
                              <option value="">{t("replacement.choose")}</option>
                              {options.map((item) => (
                                <option
                                  key={item.timetable_entry_id}
                                  value={item.timetable_entry_id}
                                >
                                  {lessonName(item)}
                                </option>
                              ))}
                              <option value="retire">{t("replacement.retire")}</option>
                            </Select>
                          </div>
                        );
                      })}
                      <Pagination
                        offset={m.offset}
                        pageSize={10}
                        count={m.requiredIds.slice(m.offset, m.offset + 10).length}
                        total={m.requiredIds.length}
                        onChange={m.setOffset}
                      />
                    </DetailSection>
                  )}
                  {p.confirmation_reasons.map((reason) => (
                    <p key={reason}>{t(`replacement.reason.${reason}`)}</p>
                  ))}
                  {!!p.publication_issues.length && (
                    <DetailSection title={t("publication.blockers")}>
                      <ul>
                        {[...new Set(p.publication_issues.map((issue) => issue.reason))].map(
                          (reason) => (
                            <li key={reason}>{t(publicationTitle(reason))}</li>
                          ),
                        )}
                      </ul>
                    </DetailSection>
                  )}
                  {p.can_confirm && (
                    <Checkbox
                      label={t("replacement.acknowledge")}
                      checked={m.acknowledged === p.preview_revision}
                      onChange={(event) =>
                        m.setAcknowledged(event.target.checked ? p.preview_revision : "")
                      }
                      disabled={m.save.isPending || m.preview.isFetching}
                    />
                  )}
                </>
              )
            )}
          </>
        )}
        {m.save.isError && (
          <ErrorState
            error={m.save.error}
            onRetry={() => {
              m.setAcknowledged("");
              m.save.reset();
              void m.preview.refetch();
            }}
          />
        )}
        <FormActions
          onCancel={close}
          dirty={m.dirty}
          submitLabel={t("replacement.confirm")}
          pending={m.save.isPending}
          disabled={
            !p?.can_confirm || m.preview.isFetching || m.acknowledged !== p.preview_revision
          }
          onSubmit={() => m.save.mutate()}
        />
      </div>
    </Dialog>
  );
}
