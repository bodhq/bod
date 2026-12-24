import type { ScheduleLesson } from "@bod/api-client/types.gen";

import {
  DateRangePicker,
  EmptyState,
  ErrorState,
  LoadingState,
  MasterDetail,
  NavigationButton,
  Panel,
  PanelHeader,
  useDiscardGuard,
  useQueryValue,
  useTranslation,
} from "@bod/core";
import { History } from "lucide-react";
import { useEffect, useState } from "react";

import { substitutionLessonKey } from "../../lessons/model";
import { RequestHistory } from "../components/RequestHistory";
import { RequestLessons } from "../components/RequestLessons";
import { TeacherRequestForm } from "../components/TeacherRequestForm";
import { useTeacherRequests } from "../hooks/useTeacherRequests";

export function TeacherRequests({
  period,
  onPeriodChange,
  onDirtyChange,
}: {
  period: { from: string; to: string };
  onPeriodChange: (value: { from: string; to: string }) => void;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const { t } = useTranslation("timetable");
  const m = useTeacherRequests(period);
  const [selected, setSelected] = useState<ScheduleLesson | null>(null);
  const [focus, setFocus] = useQueryValue("focusLesson");
  useEffect(() => {
    if (!focus || selected || !m.schedule.isSuccess) return;
    const target = m.lessons.find((row) => substitutionLessonKey(row) === focus);
    if (target) setSelected(target);
    setFocus("", {}, { replace: true });
  }, [focus, setFocus, m.lessons, selected, m.schedule.isSuccess]);
  const [history, setHistory] = useState(false);
  const [draft, setDraft] = useState({ dirty: false, pending: false });
  const dirty = !!selected && draft.dirty;
  const pending = !!selected && draft.pending;
  useEffect(() => {
    onDirtyChange?.(dirty);
    return () => onDirtyChange?.(false);
  }, [dirty, onDirtyChange]);
  const guard = useDiscardGuard(dirty, pending);
  const close = () => {
    setSelected(null);
    setHistory(false);
  };
  const key = selected ? substitutionLessonKey(selected) : undefined;
  return (
    <MasterDetail
      detailKey={key}
      active={!!selected || history}
      navigation={
        <Panel className="ui-stack" data-compact="true">
          <div className="ui-master-detail-compact">
            <NavigationButton
              size="default"
              onClick={() => setHistory(true)}
              data-pane-focus={!selected || undefined}
            >
              <History aria-hidden="true" size={16} />
              {t("requests.sent")}
            </NavigationButton>
          </div>
          <PanelHeader
            variant="page"
            title={t("requests.new")}
            description={t("requests.approvalHint")}
          />
          <DateRangePicker
            label={t("substitute.period")}
            value={period}
            disabled={pending}
            onChange={(value) =>
              guard(() => {
                close();
                onPeriodChange(value);
              })
            }
            error={m.valid ? undefined : t("daily.invalidPeriod")}
          />
          {!m.valid ? null : m.schedule.isLoading ? (
            <LoadingState>{t("review.loading")}</LoadingState>
          ) : m.schedule.isError ? (
            <ErrorState error={m.schedule.error} onRetry={m.schedule.refetch} />
          ) : !m.lessons.length ? (
            <EmptyState title={t("requests.noLessons")} />
          ) : (
            <RequestLessons
              key={`${period.from}:${period.to}`}
              lessons={m.lessons}
              active={key}
              disabled={pending}
              onSelect={(lesson) => {
                if (substitutionLessonKey(lesson) !== key)
                  guard(() => {
                    setDraft({ dirty: false, pending: false });
                    setSelected(lesson);
                  });
              }}
            />
          )}
        </Panel>
      }
    >
      {selected ? (
        <TeacherRequestForm
          key={key}
          lesson={selected}
          onClose={close}
          onStateChange={setDraft}
          onSaved={() => {
            setSelected(null);
            setHistory(true);
          }}
        />
      ) : (
        <RequestHistory model={m} onBack={close} />
      )}
    </MasterDetail>
  );
}
