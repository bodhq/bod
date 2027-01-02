import type { ScheduleLesson } from "@bod/api-client/types.gen";

import {
  DateRangePicker,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  MasterDetail,
  NavigationButton,
  Panel,
  PanelHeader,
  Stack,
  useDiscardGuard,
  useQueryValue,
  useTranslation,
} from "@bod/core";
import { History } from "lucide-react";
import { useEffect, useRef, useState } from "react";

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
  const searchRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState("");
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
    <Stack>
      <PanelHeader
        variant="page"
        title={t("substitute.proposals")}
        description={t("substitute.proposalsHint")}
      />
      <MasterDetail
        active={history}
        navigation={
          <Panel stack>
            <PanelHeader
              level="h3"
              title={t("requests.new")}
              description={t("requests.approvalHint")}
            />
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
            <div className="ui-pane-filters">
              <DateRangePicker
                label={t("substitute.period")}
                value={period}
                disabled={pending}
                onChange={(value) =>
                  guard(() => {
                    close();
                    setSearch("");
                    onPeriodChange(value);
                  })
                }
                error={m.valid ? undefined : t("daily.invalidPeriod")}
              />
              {m.valid && m.schedule.isSuccess && m.lessons.length > 0 && (
                <Input
                  ref={searchRef}
                  type="search"
                  label={t("requests.search")}
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              )}
            </div>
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
                search={search}
                searchRef={searchRef}
                onClear={() => setSearch("")}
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
        <RequestHistory model={m} onBack={close} />
      </MasterDetail>
      {selected && (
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
      )}
    </Stack>
  );
}
