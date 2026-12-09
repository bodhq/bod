import type { ScheduleLesson } from "@bod/api-client/types.gen";

import {
  Badge,
  Button,
  DateBadge,
  DateRangePicker,
  DateText,
  EmptyState,
  ErrorState,
  LoadingState,
  Pagination,
  Panel,
  PanelHeader,
  RecordRow,
  timeLabel,
  useConfirm,
  useTranslation,
} from "@bod/core";
import { useState } from "react";

import { TeacherRequestForm } from "./TeacherRequestForm";
import { useTeacherRequests } from "./useTeacherRequests";

export function TeacherRequests({
  period,
  onPeriodChange,
  onDirtyChange,
}: {
  period: { from: string; to: string };
  onPeriodChange: (value: { from: string; to: string }) => void;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const { t } = useTranslation("timetable"),
    confirm = useConfirm();
  const m = useTeacherRequests(period);
  const [selected, setSelected] = useState<ScheduleLesson | null>(null);
  return (
    <div className="ui-stack">
      <Panel className="ui-stack">
        <PanelHeader title={t("requests.new")} description={t("requests.approvalHint")} />
        <DateRangePicker
          label={t("substitute.period")}
          value={period}
          onChange={onPeriodChange}
          error={m.valid ? undefined : t("daily.invalidPeriod")}
        />
        {m.schedule.isLoading ? (
          <LoadingState>{t("review.loading")}</LoadingState>
        ) : m.schedule.isError ? (
          <ErrorState error={m.schedule.error} onRetry={m.schedule.refetch} />
        ) : !m.lessons.length ? (
          <EmptyState title={t("requests.noLessons")} />
        ) : (
          <ul className="ui-plain-list">
            {m.lessons.map((lesson) => (
              <RecordRow
                key={`${lesson.timetable_entry_id}:${lesson.scheduled_date}`}
                title={lesson.subject_name}
                metadata={
                  <>
                    <DateBadge value={lesson.starts_at} />
                    <Badge kind="time">
                      {timeLabel(lesson.starts_at)}–{timeLabel(lesson.ends_at)}
                    </Badge>
                    <Badge kind="group">{lesson.group_name}</Badge>
                  </>
                }
                actions={
                  <Button variant="secondary" onClick={() => setSelected(lesson)}>
                    {t("requests.new")}
                  </Button>
                }
              />
            ))}
          </ul>
        )}
      </Panel>
      <Panel className="ui-stack">
        <PanelHeader title={t("requests.title")} description={t("requests.historyHint")} />
        {m.requests.isPending ? (
          <LoadingState>{t("review.loading")}</LoadingState>
        ) : m.requests.isError ? (
          <ErrorState error={m.requests.error} onRetry={m.requests.refetch} />
        ) : !m.requests.data.length ? (
          <EmptyState title={t("requests.empty")} />
        ) : (
          <>
            <ul className="ui-plain-list">
              {m.requests.data.map((request) => (
                <RecordRow
                  key={request.id}
                  title={request.reason}
                  metadata={
                    <>
                      <DateBadge value={request.created_at} />
                      <Badge
                        kind="status"
                        tone={
                          request.status === "proposed"
                            ? "warning"
                            : request.status === "applied"
                              ? "success"
                              : "neutral"
                        }
                      >
                        {t(`substitute.${request.status}`)}
                      </Badge>
                    </>
                  }
                  actions={
                    request.status === "proposed" && (
                      <Button
                        variant="secondary"
                        disabled={m.withdraw.isPending}
                        onClick={() =>
                          confirm({
                            title: t("requests.withdraw"),
                            description: t("requests.withdrawHint"),
                            confirmLabel: t("requests.withdraw"),
                            onConfirm: () => m.withdraw.mutateAsync(request.id),
                          })
                        }
                      >
                        {t("requests.withdraw")}
                      </Button>
                    )
                  }
                >
                  <ul>
                    {request.changes.map((change) => (
                      <li key={change.lesson_occurrence_id}>
                        {t(
                          change.change_type === "cancelled"
                            ? "requests.cancelLesson"
                            : "requests.move",
                        )}
                        {change.replacement_date && (
                          <>
                            {" "}
                            <DateText value={change.replacement_date} />
                          </>
                        )}
                      </li>
                    ))}
                  </ul>
                  {request.decision_note && <p>{request.decision_note}</p>}
                </RecordRow>
              ))}
            </ul>
            <Pagination
              offset={m.offset}
              pageSize={20}
              count={m.requests.data.length}
              pending={m.requests.isFetching}
              onChange={m.setOffset}
            />
          </>
        )}
        {m.withdraw.isError && <ErrorState error={m.withdraw.error} />}
      </Panel>
      {selected && (
        <TeacherRequestForm
          onDirtyChange={onDirtyChange}
          lesson={selected}
          onClose={() => setSelected(null)}
          onSaved={() => {
            setSelected(null);
            void m.requests.refetch();
          }}
        />
      )}
    </div>
  );
}
