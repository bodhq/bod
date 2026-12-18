import {
  addDays,
  DateRangePicker,
  DateText,
  Dialog,
  EmptyState,
  ErrorState,
  LoadingState,
  NavigationButton,
  Pagination,
  RecordRow,
  useTranslation,
} from "@bod/core";
import { History } from "lucide-react";
import { useState } from "react";

import { useRetiredLessons } from "../api";
export function RetiredLessonsButton({
  from,
  studentId = "",
}: {
  from: string;
  studentId?: string;
}) {
  const { t } = useTranslation("timetable");
  const [open, setOpen] = useState(false);
  return (
    <>
      <NavigationButton
        size="default"
        aria-label={t("history.lessons")}
        onClick={() => setOpen(true)}
      >
        <History size={18} />
        {t("history.lessons")}
      </NavigationButton>
      {open && <RetiredLessons from={from} studentId={studentId} onClose={() => setOpen(false)} />}
    </>
  );
}
function RetiredLessons({
  from,
  studentId,
  onClose,
}: {
  from: string;
  studentId: string;
  onClose: () => void;
}) {
  const { t } = useTranslation("timetable");
  const [period, setPeriod] = useState({ from, to: addDays(from, 6) });
  const [offset, setOffset] = useState(0);
  const valid =
    !!period.from &&
    !!period.to &&
    period.from <= period.to &&
    period.to <= addDays(period.from, 92);
  const query = useRetiredLessons(period.from, period.to, studentId, valid);
  const rows = query.data?.slice(offset, offset + 20) ?? [];
  return (
    <Dialog
      open
      size="wide"
      title={t("history.lessons")}
      description={t("history.hint")}
      onClose={onClose}
      showCancel
    >
      <div className="ui-stack">
        <DateRangePicker
          label={t("substitute.period")}
          value={period}
          onChange={(value) => {
            setPeriod(value);
            setOffset(0);
          }}
        />
        {!valid ? (
          <p role="alert">{t("daily.invalidPeriod")}</p>
        ) : query.isPending ? (
          <LoadingState />
        ) : query.isError ? (
          <ErrorState error={query.error} onRetry={query.refetch} />
        ) : !rows.length ? (
          <EmptyState title={t("history.empty")} />
        ) : (
          <ul className="ui-plain-list">
            {rows.map((row) => (
              <RecordRow key={row.lesson_occurrence_id} title={row.subject_name}>
                <p>
                  {row.group_name}
                  {", "}
                  {row.teacher_name}
                </p>
                <p>
                  <DateText value={row.starts_at} includeTime />
                  {" – "}
                  <DateText value={row.ends_at} includeTime />
                </p>
                {row.room_name && <p>{row.room_name}</p>}
                <p>
                  {t("history.replacedAt")} <DateText value={row.retired_at} includeTime />
                </p>
              </RecordRow>
            ))}
          </ul>
        )}
        <Pagination
          offset={offset}
          pageSize={20}
          count={rows.length}
          pending={query.isFetching}
          onChange={setOffset}
        />
      </div>
    </Dialog>
  );
}
