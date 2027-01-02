import type { ReplacedLesson, VersionOverview } from "@bod/api-client";

import {
  addDays,
  Button,
  Checkbox,
  DateText,
  DetailList,
  DetailSection,
  Dialog,
  dateLabel,
  EmptyState,
  ErrorState,
  FormActions,
  LoadingState,
  MoreRows,
  Select,
  Stack,
  SupportingText,
  useDiscardChanges,
  useTranslation,
  useUnsavedChanges,
} from "@bod/core";
import { useState } from "react";

import { useReplacement } from "../hooks/useReplacement";
import { publicationTitle } from "../publication";
import { lessonKey } from "../transfers";
import { TransferOutcomes } from "./TransferOutcomes";

export function ReplacePublishedButton({ overview }: { overview: VersionOverview }) {
  const { t } = useTranslation("timetable");
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>{t("replacement.previewAction")}</Button>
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
  const termLabel = (item: ReplacedLesson) => {
    const teacher = overview.assignments.find((row) => row.teacher_id === item.teacher_id);
    const time = `${timeFormatter.format(new Date(item.starts_at))}–${timeFormatter.format(new Date(item.ends_at))}`;
    return [dateLabel(item.scheduled_date), time, teacher?.teacher_name].filter(Boolean).join(", ");
  };
  const lessonName = (row: ReplacedLesson) => {
    const assignment = overview.assignments.find(
      (item) => item.group_id === row.group_id && item.subject_id === row.subject_id,
    );

    return t("replacement.lesson", {
      subject: assignment?.subject_name ?? t("copy.subject"),
      group: assignment?.group_name ?? t("copy.group"),
      time: `${dateLabel(row.scheduled_date)}, ${timeFormatter.format(new Date(row.starts_at))}–${timeFormatter.format(new Date(row.ends_at))}`,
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
      <Stack>
        {m.plans.isLoading || m.versions.isLoading ? (
          <LoadingState layout="detail" />
        ) : m.plans.error || m.versions.error ? (
          <ErrorState
            error={m.plans.error ?? m.versions.error}
            onRetry={() => Promise.all([m.plans.refetch(), m.versions.refetch()])}
          />
        ) : !m.choices.length ? (
          <EmptyState title={t("replacement.empty")} />
        ) : (
          <>
            {m.choices.length > 1 && (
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
            )}
            {m.preview.isPending ? (
              <LoadingState layout="detail" />
            ) : m.preview.isError ? (
              <ErrorState error={m.preview.error} onRetry={m.preview.refetch} />
            ) : (
              p && (
                <>
                  <DetailList
                    layout="pairs"
                    items={[
                      { key: "old", label: t("replacement.original"), value: p.original.name },
                      { key: "new", label: t("replacement.new"), value: p.replacement.name },
                      {
                        key: "from",
                        kind: "date",
                        label: t("version.from"),
                        value: <DateText value={p.affected_from} />,
                      },
                      {
                        key: "to",
                        kind: "date",
                        label: t("version.to"),
                        value: <DateText value={addDays(p.affected_to, -1)} />,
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
                  {!!m.total && (
                    <DetailSection title={t("replacement.mapping")}>
                      <SupportingText>{t("replacement.mappingHint")}</SupportingText>
                      {m.page.map(({ id, before, options, value, automatic }) => (
                        <Select
                          key={id}
                          label={lessonName(before)}
                          value={value}
                          onValueChange={(next) =>
                            m.choose(
                              id,
                              next === "retire"
                                ? next
                                : options.find((item) => lessonKey(item) === next),
                            )
                          }
                          disabled={m.save.isPending}
                        >
                          <option value="">
                            {automatic && !value
                              ? t("replacement.automatic", { term: termLabel(automatic) })
                              : t("replacement.choose")}
                          </option>
                          {options.map((item) => (
                            <option key={lessonKey(item)} value={lessonKey(item)}>
                              {termLabel(item)}
                            </option>
                          ))}
                          <option value="retire">{t("replacement.retire")}</option>
                        </Select>
                      ))}
                      <MoreRows
                        offset={m.offset}
                        pageSize={10}
                        total={m.total}
                        onChange={m.setOffset}
                      />
                    </DetailSection>
                  )}
                  {m.preview.isFetching ? (
                    <LoadingState layout="inline">{t("review.checking")}</LoadingState>
                  ) : (
                    p.confirmation_reasons.map((reason) => (
                      <p key={reason}>{t(`replacement.reason.${reason}`)}</p>
                    ))
                  )}
                  {!m.preview.isFetching && !!p.publication_issues.length && (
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
                  {!m.preview.isFetching && !m.preview.isPlaceholderData && m.outcomes && (
                    <>
                      <TransferOutcomes
                        key={p.preview_revision}
                        overview={overview}
                        outcomes={m.outcomes}
                      />
                      {m.outcomes.incomplete && (
                        <ErrorState
                          message={t("replacement.incomplete")}
                          onRetry={m.preview.refetch}
                        />
                      )}
                    </>
                  )}
                  {p.can_confirm && !m.outcomes?.incomplete && (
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
            !m.preview.isSuccess ||
            !p?.can_confirm ||
            m.outcomes?.incomplete ||
            m.preview.isPlaceholderData ||
            m.preview.isFetching ||
            m.acknowledged !== p.preview_revision
          }
          onSubmit={m.submit}
        />
      </Stack>
    </Dialog>
  );
}
