import type { usePersonalDay } from "../hooks/usePersonalDay";

import {
  dateLabel,
  ErrorState,
  Panel,
  PanelHeader,
  SectionLink,
  Select,
  Skeleton,
  useTranslation,
} from "@bod/core";
import { useState } from "react";

import { useModuleLink } from "../../hooks/useModuleLink";
import { AttendanceSummary } from "./AttendanceSummary";
import { OverviewList, OverviewRow } from "./OverviewList";

export function PersonalAttendance({ model }: { model: ReturnType<typeof usePersonalDay> }) {
  const link = useModuleLink();
  const { t } = useTranslation("overview");
  const { attendance, requests, pending, requestEnabled, studentQuery } = model;
  const records = attendance.data ?? [];
  const [subject, setSubject] = useState("");
  const [lesson, setLesson] = useState("");
  const subjects = new Map(
    records.map((row) => [row.subject_id || row.subject_name, row.subject_name]),
  );
  const current = subjects.has(subject) ? subject : "";
  const filtered = records
    .filter((row) => !current || (row.subject_id || row.subject_name) === current)
    .sort((a, b) => Date.parse(b.starts_at ?? "") - Date.parse(a.starts_at ?? ""));
  const selected = filtered.find((row) => row.id === lesson);
  return (
    <Panel surface="card" stack="compact">
      <PanelHeader
        title={t("attendance.title")}
        description={t("attendance.month")}
        actionLayout="inline"
        actions={
          <SectionLink href={link("classbook", `view=overview&${studentQuery}`)}>
            {t("attendance.details")}
          </SectionLink>
        }
      />
      {attendance.isError && <ErrorState error={attendance.error} onRetry={attendance.refetch} />}
      {requestEnabled && requests.isError && (
        <ErrorState error={requests.error} onRetry={requests.refetch} />
      )}
      {requestEnabled && requests.isSuccess && pending > 0 && (
        <OverviewList>
          <OverviewRow
            title={t("attendance.submitted", { count: pending })}
            action={
              <SectionLink href={link("classbook", `view=excuses&${studentQuery}`)}>
                {t("attendance.requests")}
              </SectionLink>
            }
          />
        </OverviewList>
      )}
      {attendance.isPending ? (
        <AttendancePlaceholder />
      ) : (
        attendance.isSuccess &&
        (records.length ? (
          <>
            <div className="overview-attendance-filters">
              <Select
                label={t("attendance.subject")}
                value={current}
                onValueChange={(value) => {
                  setSubject(value);
                  setLesson("");
                }}
              >
                <option value="">{t("attendance.allSubjects")}</option>
                {[...subjects]
                  .sort((a, b) => a[1].localeCompare(b[1]))
                  .map(([id, name]) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
              </Select>
              <Select
                label={t("attendance.lesson")}
                searchable
                value={selected?.id ?? ""}
                onValueChange={setLesson}
              >
                <option value="">{t("attendance.allLessons")}</option>
                {filtered.map((row) => (
                  <option key={row.id} value={row.id}>
                    {[row.starts_at && dateLabel(row.starts_at, true), row.subject_name].join(" ")}
                  </option>
                ))}
              </Select>
            </div>
            {selected ? (
              <OverviewList>
                <OverviewRow
                  title={t(`attendance.${selected.status}`)}
                  detail={
                    <>
                      {selected.excuse_state !== "not_required" && (
                        <span>
                          {t(
                            selected.excuse_state === "pending"
                              ? "attendance.pendingReview"
                              : `attendance.${selected.excuse_state}`,
                          )}
                        </span>
                      )}
                      {!!selected.absence_minutes && (
                        <span>{t("attendance.minutes", { count: selected.absence_minutes })}</span>
                      )}
                    </>
                  }
                />
              </OverviewList>
            ) : (
              <AttendanceSummary records={filtered} />
            )}
          </>
        ) : (
          <p className="overview-note">{t("attendance.noRecords")}</p>
        ))
      )}
    </Panel>
  );
}

export function AttendancePlaceholder() {
  return (
    <div className="overview-attendance" aria-hidden="true">
      <Skeleton variant="control" />
      <Skeleton count={4} />
    </div>
  );
}
